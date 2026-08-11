import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { Room, RoomStatus } from '../apartments/entities/room.entity';
import { BillingEngineService } from '../bills/billing-engine.service';
import {
  MeterReading,
  MeterType,
} from '../bills/entities/meter-reading.entity';
import { Tenant } from '../tenants/entities/tenant.entity';
import { CreateLeaseDto } from './dto/create-lease.dto';
import { ListLeasesQueryDto } from './dto/list-leases-query.dto';
import { UpdateLeaseDto } from './dto/update-lease.dto';
import { DepositType } from './entities/deposit.entity';
import { LeaseFee } from './entities/lease-fee.entity';
import { Lease, LeaseStatus } from './entities/lease.entity';
import {
  LeaseLifecycleService,
  LeaseWithExpiredFlag,
  startOfLeaseDay,
} from './lease-lifecycle.service';

/** 租约管理：签约、变更、激活、退租，与押金账单/房间状态/账单引擎联动 */
@Injectable()
export class LeasesService {
  constructor(
    @InjectRepository(Lease)
    private readonly leasesRepository: Repository<Lease>,
    @InjectRepository(Room)
    private readonly roomsRepository: Repository<Room>,
    @InjectRepository(Tenant)
    private readonly tenantsRepository: Repository<Tenant>,
    private readonly dataSource: DataSource,
    private readonly billingEngine: BillingEngineService,
    private readonly lifecycle: LeaseLifecycleService,
  ) {}

  /** 按组织列出租约（含房间、租客、费用），每条附带 hasExpired */
  async list(
    organizationId: string,
    filters?: ListLeasesQueryDto,
  ): Promise<LeaseWithExpiredFlag<Lease>[]> {
    const leases = await this.leasesRepository.find({
      where: {
        organizationId,
        ...(filters?.status ? { status: filters.status } : {}),
        ...(filters?.roomId ? { roomId: filters.roomId } : {}),
      },
      relations: { room: { apartment: true }, tenant: true, fees: true },
      order: { createdAt: 'DESC' },
    });
    return this.lifecycle.withLeaseExpiredFlag(leases);
  }

  /** 租约详情（含房间、租客、费用、押金）；不存在或不属于该组织时 404 */
  async getById(
    organizationId: string,
    id: string,
  ): Promise<LeaseWithExpiredFlag<Lease>> {
    const lease = await this.leasesRepository.findOne({
      where: { id, organizationId },
      relations: {
        room: { apartment: true },
        tenant: true,
        fees: true,
        deposits: true,
      },
    });
    if (!lease) throw new NotFoundException('租约不存在');
    return { ...lease, hasExpired: this.lifecycle.hasExpired(lease) };
  }

  /**
   * 创建租约：校验房间（本组织 + 空置）与租客（本组织）后，事务内写入租约与费用。
   * 初始状态 ACTIVE 时联动：押金账单、初始水电读数（DTO 提供时）、房间置已租、生成当期账单。
   */
  async create(
    organizationId: string,
    dto: CreateLeaseDto,
  ): Promise<LeaseWithExpiredFlag<Lease>> {
    const room = await this.roomsRepository.findOne({
      where: { id: dto.roomId, apartment: { organizationId } },
      relations: { apartment: true },
    });
    if (!room) throw new NotFoundException('房间不存在');
    if (room.status !== RoomStatus.VACANT) {
      throw new BadRequestException('仅空置房间可以签约');
    }
    const tenant = await this.tenantsRepository.findOne({
      where: { id: dto.tenantId, organizationId },
    });
    if (!tenant) throw new NotFoundException('租客不存在');

    const status = dto.status ?? LeaseStatus.DRAFT;
    const leaseId = await this.dataSource.transaction(async (manager) => {
      const lease = await manager.getRepository(Lease).save(
        manager.getRepository(Lease).create({
          organizationId,
          roomId: dto.roomId,
          tenantId: dto.tenantId,
          startDate: startOfLeaseDay(dto.startDate).toDate(),
          endDate: startOfLeaseDay(dto.endDate).toDate(),
          rentCycle: dto.rentCycle,
          rentAmount: dto.rentAmount,
          depositAmount: dto.roomDepositAmount ?? 0,
          keyDepositAmount: dto.keyDepositAmount ?? 0,
          waterUnitPrice: dto.waterUnitPrice,
          powerUnitPrice: dto.powerUnitPrice,
          status,
        }),
      );
      const fees = dto.fees?.length
        ? await manager
            .getRepository(LeaseFee)
            .save(dto.fees.map((fee) => ({ ...fee, leaseId: lease.id })))
        : [];

      if (status === LeaseStatus.ACTIVE) {
        await this.billingEngine.createDepositBill(
          lease,
          DepositType.ROOM,
          lease.depositAmount,
          manager,
        );
        await this.billingEngine.createDepositBill(
          lease,
          DepositType.KEY,
          lease.keyDepositAmount,
          manager,
        );
        await this.saveInitialReadings(
          manager,
          lease,
          dto.initialWaterReading,
          dto.initialPowerReading,
        );
        await manager
          .getRepository(Room)
          .update(room.id, { status: RoomStatus.OCCUPIED });
        await this.billingEngine.generateLeaseBills(
          { ...lease, fees },
          { onlyCurrentPeriod: true },
          manager,
        );
      }
      return lease.id;
    });
    return this.getById(organizationId, leaseId);
  }

  /** 变更 ACTIVE 租约的租金/水电单价；提供 fees 时整体替换（软删旧的 + 建新的） */
  async update(
    organizationId: string,
    id: string,
    dto: UpdateLeaseDto,
  ): Promise<LeaseWithExpiredFlag<Lease>> {
    const lease = await this.getById(organizationId, id);
    if (lease.status !== LeaseStatus.ACTIVE) {
      throw new BadRequestException('仅生效租约可以变更');
    }
    await this.dataSource.transaction(async (manager) => {
      const data: Partial<Lease> = {};
      if (dto.rentAmount !== undefined) data.rentAmount = dto.rentAmount;
      if (dto.waterUnitPrice !== undefined)
        data.waterUnitPrice = dto.waterUnitPrice;
      if (dto.powerUnitPrice !== undefined)
        data.powerUnitPrice = dto.powerUnitPrice;
      if (Object.keys(data).length > 0) {
        await manager.getRepository(Lease).update(id, data);
      }
      if (dto.fees) {
        await manager.getRepository(LeaseFee).softDelete({ leaseId: id });
        if (dto.fees.length > 0) {
          await manager
            .getRepository(LeaseFee)
            .save(dto.fees.map((fee) => ({ ...fee, leaseId: id })));
        }
      }
    });
    return this.getById(organizationId, id);
  }

  /**
   * 激活草稿租约（DRAFT → ACTIVE）：房间必须空置。
   * 事务内：置 ACTIVE、创建押金账单、无读数则按 0 补齐初始读数、房间置已租、生成当期账单。
   */
  async activate(
    organizationId: string,
    id: string,
  ): Promise<LeaseWithExpiredFlag<Lease>> {
    const lease = await this.leasesRepository.findOne({
      where: { id, organizationId },
      relations: { fees: true },
    });
    if (!lease) throw new NotFoundException('租约不存在');
    if (lease.status !== LeaseStatus.DRAFT) {
      throw new BadRequestException('仅草稿状态的租约可以激活');
    }
    const room = await this.roomsRepository.findOne({
      where: { id: lease.roomId, apartment: { organizationId } },
    });
    if (!room) throw new NotFoundException('房间不存在');
    if (room.status !== RoomStatus.VACANT) {
      throw new BadRequestException('房间非空置，无法激活租约');
    }

    await this.dataSource.transaction(async (manager) => {
      await manager
        .getRepository(Lease)
        .update(id, { status: LeaseStatus.ACTIVE });
      const activeLease = { ...lease, status: LeaseStatus.ACTIVE };
      await this.billingEngine.createDepositBill(
        activeLease,
        DepositType.ROOM,
        lease.depositAmount,
        manager,
      );
      await this.billingEngine.createDepositBill(
        activeLease,
        DepositType.KEY,
        lease.keyDepositAmount,
        manager,
      );
      const readingCount = await manager.getRepository(MeterReading).count({
        where: { leaseId: id },
      });
      if (readingCount === 0) {
        await this.saveInitialReadings(manager, activeLease, 0, 0);
      }
      await manager
        .getRepository(Room)
        .update(lease.roomId, { status: RoomStatus.OCCUPIED });
      await this.billingEngine.generateLeaseBills(
        activeLease,
        { onlyCurrentPeriod: true },
        manager,
      );
    });
    return this.getById(organizationId, id);
  }

  /** 退租（ACTIVE → TERMINATED）：记录退租时间，房间置空置 */
  async terminate(
    organizationId: string,
    id: string,
  ): Promise<LeaseWithExpiredFlag<Lease>> {
    const lease = await this.leasesRepository.findOne({
      where: { id, organizationId },
    });
    if (!lease) throw new NotFoundException('租约不存在');
    if (lease.status !== LeaseStatus.ACTIVE) {
      throw new BadRequestException('仅生效租约可以退租');
    }
    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(Lease).update(id, {
        status: LeaseStatus.TERMINATED,
        terminatedAt: new Date(),
      });
      await manager
        .getRepository(Room)
        .update(lease.roomId, { status: RoomStatus.VACANT });
    });
    return this.getById(organizationId, id);
  }

  /** 写入初始水电读数（readingDate 为起租日 UTC 零点）；未提供的读数跳过 */
  private async saveInitialReadings(
    manager: EntityManager,
    lease: Lease,
    waterValue?: number,
    powerValue?: number,
  ) {
    const readings = manager.getRepository(MeterReading);
    const readingDate = startOfLeaseDay(lease.startDate).toDate();
    const base = {
      organizationId: lease.organizationId,
      roomId: lease.roomId,
      leaseId: lease.id,
      readingDate,
    };
    if (waterValue !== undefined) {
      await readings.save(
        readings.create({
          ...base,
          meterType: MeterType.WATER,
          value: waterValue,
        }),
      );
    }
    if (powerValue !== undefined) {
      await readings.save(
        readings.create({
          ...base,
          meterType: MeterType.POWER,
          value: powerValue,
        }),
      );
    }
  }
}
