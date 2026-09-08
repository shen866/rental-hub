import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Raw, Repository } from 'typeorm';
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import { paginate } from '../../../common/utils/paginate';
import { mulMoney } from '../../../common/utils/money.util';
import { ApartmentsService } from '../../apartments';
import { Room, RoomStatus } from '../../apartments/entities/room.entity';
import { Tenant } from '../../tenants/entities/tenant.entity';
import { CreateLeaseDto } from '../dto/create-lease.dto';
import { ListLeasesQueryDto } from '../dto/list-leases-query.dto';
import { UpdateLeaseDto } from '../dto/update-lease.dto';
import { LeaseFee } from '../entities/lease-fee.entity';
import { Lease, LeaseStatus } from '../entities/lease.entity';
import { isImportedLeaseManaged } from '../entities/import-handover';
import {
  LeaseLifecycleService,
  LeaseWithExpiredFlag,
  startOfLeaseDay,
} from './lease-lifecycle.service';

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
    private readonly apartmentsService: ApartmentsService,
    private readonly lifecycle: LeaseLifecycleService,
  ) {}

  async list(
    filters?: ListLeasesQueryDto,
  ): Promise<PaginatedResult<LeaseWithExpiredFlag<Lease>>> {
    const result = await paginate(
      this.leasesRepository,
      {
        where: {
          ...(filters?.status ? { status: filters.status } : {}),
          ...(filters?.roomId ? { roomId: filters.roomId } : {}),
          importHandover: Raw(
            (alias) =>
              `(${alias} IS NULL OR ${alias} @> '{"managementStatus":"MANAGED"}'::jsonb)`,
          ),
        },
        relations: { room: { apartment: true }, tenant: true, fees: true },
        order: { createdAt: 'DESC' },
      },
      filters?.page,
      filters?.pageSize,
    );
    return {
      items: this.lifecycle.withLeaseExpiredFlag(result.items),
      total: result.total,
    };
  }

  async getById(id: string): Promise<LeaseWithExpiredFlag<Lease>> {
    const lease = await this.leasesRepository.findOne({
      where: {
        id,
        importHandover: Raw(
          (alias) =>
            `(${alias} IS NULL OR ${alias} @> '{"managementStatus":"MANAGED"}'::jsonb)`,
        ),
      },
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

  async assertSignable(dto: CreateLeaseDto): Promise<{ room: Room }> {
    const room = await this.roomsRepository.findOne({
      where: { id: dto.roomId },
      relations: { apartment: true },
    });
    if (!room) throw new NotFoundException('房间不存在');
    if (room.status !== RoomStatus.VACANT) {
      throw new BadRequestException('仅空置房间可以签约');
    }
    const stagedOccupancy = await this.leasesRepository
      .createQueryBuilder('lease')
      .where('lease.roomId = :roomId', { roomId: room.id })
      .andWhere(`lease."importHandover"->>'managementStatus' = 'STAGED'`)
      .andWhere(`lease."importHandover"->>'occupancy' = '在住'`)
      .getExists();
    if (stagedOccupancy)
      throw new BadRequestException(
        '该房间存在待接管的导入租约，请先在导入模块处理',
      );
    await this.apartmentsService.assertApartmentRentable(room.apartmentId);
    const tenant = await this.tenantsRepository.findOne({
      where: { id: dto.tenantId },
    });
    if (!tenant) throw new NotFoundException('租客不存在');
    return { room };
  }

  async createLeaseRecord(
    manager: EntityManager,
    dto: CreateLeaseDto,
  ): Promise<{ lease: Lease; fees: LeaseFee[] }> {
    const status = dto.status ?? LeaseStatus.DRAFT;
    const lease = await manager.getRepository(Lease).save(
      manager.getRepository(Lease).create({
        roomId: dto.roomId,
        tenantId: dto.tenantId,
        startDate: startOfLeaseDay(dto.startDate).toDate(),
        endDate: startOfLeaseDay(dto.endDate).toDate(),
        rentCycle: dto.rentCycle,
        rentAmount: dto.rentAmount,
        // 押金默认两倍房租（F-8），可覆盖为任意金额（含 0）
        depositAmount: dto.roomDepositAmount ?? mulMoney(dto.rentAmount, 2),
        keyDepositAmount: dto.keyDepositAmount ?? 0,
        waterUnitPrice: dto.waterUnitPrice,
        powerUnitPrice: dto.powerUnitPrice,
        note: dto.note ?? null,
        status,
        // 到期自动续租默认开启（F-21），可由签约方逐份关闭
        autoRenew: dto.autoRenew ?? true,
      }),
    );
    const fees = dto.fees?.length
      ? await manager
          .getRepository(LeaseFee)
          .save(dto.fees.map((fee) => ({ ...fee, leaseId: lease.id })))
      : [];
    return { lease, fees };
  }

  async occupyRoom(manager: EntityManager, roomId: string): Promise<void> {
    await manager.getRepository(Room).update(roomId, {
      status: RoomStatus.OCCUPIED,
    });
  }

  async update(
    id: string,
    dto: UpdateLeaseDto,
  ): Promise<LeaseWithExpiredFlag<Lease>> {
    const lease = await this.getById(id);
    if (lease.status !== LeaseStatus.ACTIVE) {
      throw new BadRequestException('仅生效租约可以变更');
    }
    // 结束日校验（F-21）：补定/延长结束日须晚于起租日且不早于今天，避免变更即过期
    const endDate = dto.endDate ? startOfLeaseDay(dto.endDate) : null;
    if (endDate) {
      if (!endDate.isAfter(startOfLeaseDay(lease.startDate), 'day')) {
        throw new BadRequestException('结束日期必须晚于起租日期');
      }
      if (endDate.isBefore(startOfLeaseDay(new Date()), 'day')) {
        throw new BadRequestException('结束日期不能早于今天');
      }
    }
    await this.dataSource.transaction(async (manager) => {
      const data: Partial<Lease> = {};
      if (endDate) {
        // 补定结束日 = 从「不定期」转回固定期限，清空自动续租留痕
        data.endDate = endDate.toDate();
        data.originalEndDate = null;
        data.autoRenewedAt = null;
      }
      if (dto.autoRenew !== undefined) data.autoRenew = dto.autoRenew;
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
    return this.getById(id);
  }

  async assertActivatable(id: string): Promise<{ lease: Lease }> {
    const lease = await this.leasesRepository.findOne({
      where: { id },
      relations: { fees: true },
    });
    if (!lease) throw new NotFoundException('租约不存在');
    if (!isImportedLeaseManaged(lease.importHandover))
      throw new BadRequestException('该租约仍在导入模块中，请先完成接管检查');
    if (lease.status !== LeaseStatus.DRAFT) {
      throw new BadRequestException('仅草稿状态的租约可以激活');
    }
    const room = await this.roomsRepository.findOne({
      where: { id: lease.roomId },
    });
    if (!room) throw new NotFoundException('房间不存在');
    if (room.status !== RoomStatus.VACANT) {
      throw new BadRequestException('房间非空置，无法激活租约');
    }
    await this.apartmentsService.assertApartmentRentable(room.apartmentId);
    return { lease };
  }

  async activateLeaseRecord(
    manager: EntityManager,
    lease: Lease,
  ): Promise<Lease> {
    await manager.getRepository(Lease).update(lease.id, {
      status: LeaseStatus.ACTIVE,
    });
    return { ...lease, status: LeaseStatus.ACTIVE };
  }

  async terminate(id: string): Promise<LeaseWithExpiredFlag<Lease>> {
    const lease = await this.leasesRepository.findOne({
      where: { id },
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
    return this.getById(id);
  }
}
