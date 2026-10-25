import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Raw, Repository } from 'typeorm';
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import { businessDateStart, startOfDay } from '../../../common/utils/date.util';
import { paginate } from '../../../common/utils/paginate';
import { mulMoney } from '../../../common/utils/money.util';
import { ApartmentsService } from '../../apartments';
import { Room, RoomStatus } from '../../apartments/entities/room.entity';
import { MasterLease } from '../../master-leases/entities/master-lease.entity';
import { Tenant } from '../../tenants/entities/tenant.entity';
import { CreateLeaseDto, LeaseFeeItemDto } from '../dto/create-lease.dto';
import { ListLeasesQueryDto } from '../dto/list-leases-query.dto';
import { UpdateLeaseDto } from '../dto/update-lease.dto';
import { FeeType } from '../entities/fee-type.entity';
import { LeaseFee } from '../entities/lease-fee.entity';
import { Lease, LeaseStatus } from '../entities/lease.entity';
import { isImportedLeaseManaged } from '../entities/import-handover';
import { allocateLeaseRef } from './lease-ref';
import {
  LeaseLifecycleService,
  LeaseWithExpiredFlag,
} from './lease-lifecycle.service';

/** 押金默认金额 = 房租 × 该倍数（F-8） */
const DEFAULT_DEPOSIT_MULTIPLIER = 2;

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

  /** 租约列表（含房间/公寓/租客/费用与是否已过期标记） */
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

  /** 租约详情（含关联信息与是否已过期标记） */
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
        contracts: true,
      },
    });
    if (!lease) throw new NotFoundException('租约不存在');
    return { ...lease, hasExpired: this.lifecycle.hasExpired(lease) };
  }

  /** 签约前置校验：房间存在且空置、公寓可租、租客存在、租期合法 */
  async assertSignable(dto: CreateLeaseDto): Promise<{ room: Room }> {
    this.assertDateOrder(dto.startDate, dto.endDate);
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
        '该房间存在待迁入的租约，请先在数据迁移中处理',
      );
    await this.apartmentsService.assertApartmentRentable(room.apartmentId);
    await this.assertWithinMasterLease(room, dto.startDate, dto.endDate);
    const tenant = await this.tenantsRepository.findOne({
      where: { id: dto.tenantId },
    });
    if (!tenant) throw new NotFoundException('租客不存在');
    return { room };
  }

  private assertDateOrder(startDate: Date | string, endDate: Date | string) {
    if (!startOfDay(endDate).isAfter(startOfDay(startDate), 'day'))
      throw new BadRequestException('结束日期必须晚于起租日期');
  }

  /** 校验分租起止日均处于当前拿房合同期限内。 */
  async assertWithinMasterLease(
    room: Room,
    startDate: Date | string,
    endDate: Date | string,
  ) {
    const masterLeaseId = room.apartment?.currentMasterLeaseId;
    if (!masterLeaseId)
      throw new BadRequestException('公寓无生效拿房合同，不能分租');
    const masterLease = await this.dataSource
      .getRepository(MasterLease)
      .findOne({ where: { id: masterLeaseId } });
    if (!masterLease)
      throw new BadRequestException('当前拿房合同不存在，不能分租');
    if (
      startOfDay(startDate).isBefore(
        startOfDay(masterLease.startDate),
        'day',
      ) ||
      startOfDay(endDate).isAfter(startOfDay(masterLease.endDate), 'day')
    )
      throw new BadRequestException('分租租期不得超过拿房合同期限');
  }

  /** 创建租约记录（日期对齐 UTC 零点；押金缺省为房租两倍，可覆盖） */
  async createLeaseRecord(
    manager: EntityManager,
    dto: CreateLeaseDto,
  ): Promise<{ lease: Lease; fees: LeaseFee[] }> {
    const status = dto.status ?? LeaseStatus.DRAFT;
    const ref = await allocateLeaseRef(manager);
    const lease = await manager.getRepository(Lease).save(
      manager.getRepository(Lease).create({
        ref,
        roomId: dto.roomId,
        tenantId: dto.tenantId,
        startDate: startOfDay(dto.startDate).toDate(),
        endDate: startOfDay(dto.endDate).toDate(),
        rentCycle: dto.rentCycle,
        rentAmount: dto.rentAmount,
        // 押金默认 DEFAULT_DEPOSIT_MULTIPLIER 倍房租（F-8），可覆盖为任意金额（含 0）
        depositAmount:
          dto.roomDepositAmount ??
          mulMoney(dto.rentAmount, DEFAULT_DEPOSIT_MULTIPLIER),
        keyDepositAmount: dto.keyDepositAmount ?? 0,
        waterUnitPrice: dto.waterUnitPrice,
        powerUnitPrice: dto.powerUnitPrice,
        note: dto.note ?? null,
        status,
        // 到期自动续租默认开启（F-21），可由签约方逐份关闭
        autoRenew: dto.autoRenew ?? true,
      }),
    );
    const feeItems = await this.buildLeaseFees(manager, lease.id, dto.fees);
    const fees = feeItems.length
      ? await manager.getRepository(LeaseFee).save(feeItems)
      : [];
    return { lease, fees };
  }

  /** 依据字典类型解析附加费，并写入名称快照（类型改名不影响历史租约） */
  private async buildLeaseFees(
    manager: EntityManager,
    leaseId: string,
    items?: LeaseFeeItemDto[],
  ): Promise<LeaseFee[]> {
    if (!items?.length) return [];
    const feeTypes = await manager
      .getRepository(FeeType)
      .findBy({ id: In(items.map((item) => item.feeTypeId)) });
    const byId = new Map(feeTypes.map((feeType) => [feeType.id, feeType]));
    return items.map((item) => {
      const feeType = byId.get(item.feeTypeId);
      if (!feeType) throw new NotFoundException('附加费类型不存在');
      return manager.getRepository(LeaseFee).create({
        leaseId,
        feeTypeId: feeType.id,
        name: feeType.name,
        type: null,
        amount: item.amount,
      });
    });
  }

  /** 变更生效租约的租金/单价/费用（费用整体替换：软删旧费用后写入新费用） */
  async update(
    id: string,
    dto: UpdateLeaseDto,
  ): Promise<LeaseWithExpiredFlag<Lease>> {
    const lease = await this.getById(id);
    if (lease.status !== LeaseStatus.ACTIVE) {
      throw new BadRequestException('仅生效租约可以变更');
    }
    // 结束日校验（F-21）：补定/延长结束日须晚于起租日且不早于今天，避免变更即过期
    const endDate = dto.endDate ? startOfDay(dto.endDate) : null;
    if (endDate) {
      if (!endDate.isAfter(startOfDay(lease.startDate), 'day')) {
        throw new BadRequestException('结束日期必须晚于起租日期');
      }
      if (endDate.isBefore(startOfDay(businessDateStart()), 'day')) {
        throw new BadRequestException('结束日期不能早于今天');
      }
      await this.assertWithinMasterLease(
        lease.room,
        lease.startDate,
        endDate.toDate(),
      );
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
        const fees = await this.buildLeaseFees(manager, id, dto.fees);
        if (fees.length > 0) {
          await manager.getRepository(LeaseFee).save(fees);
        }
      }
    });
    return this.getById(id);
  }

  /** 激活前置校验：租约为草稿、房间已空置、公寓可租 */
  async assertActivatable(id: string): Promise<{ lease: Lease }> {
    const lease = await this.leasesRepository.findOne({
      where: { id },
      relations: { fees: true },
    });
    if (!lease) throw new NotFoundException('租约不存在');
    if (!isImportedLeaseManaged(lease.importHandover))
      throw new BadRequestException('该租约尚未完成数据迁移，请先完成迁入确认');
    if (lease.status !== LeaseStatus.DRAFT) {
      throw new BadRequestException('仅草稿状态的租约可以激活');
    }
    const room = await this.roomsRepository.findOne({
      where: { id: lease.roomId },
      relations: { apartment: true },
    });
    if (!room) throw new NotFoundException('房间不存在');
    if (room.status !== RoomStatus.VACANT) {
      throw new BadRequestException('房间非空置，无法激活租约');
    }
    await this.apartmentsService.assertApartmentRentable(room.apartmentId);
    if (!lease.endDate)
      throw new BadRequestException(
        '分租租期必须有结束日期且不得超过拿房合同期限',
      );
    this.assertDateOrder(lease.startDate, lease.endDate);
    await this.assertWithinMasterLease(room, lease.startDate, lease.endDate);
    return { lease };
  }

  /** 租约置 ACTIVE（返回更新后的实体副本） */
  async activateLeaseRecord(
    manager: EntityManager,
    lease: Lease,
  ): Promise<Lease> {
    await manager.getRepository(Lease).update(lease.id, {
      status: LeaseStatus.ACTIVE,
    });
    return { ...lease, status: LeaseStatus.ACTIVE };
  }
}
