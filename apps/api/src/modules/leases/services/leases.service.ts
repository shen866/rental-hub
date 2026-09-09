import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import { startOfUtcDay } from '../../../common/utils/date.util';
import { paginate } from '../../../common/utils/paginate';
import { mulMoney } from '../../../common/utils/money.util';
import { ApartmentsService } from '../../apartments/apartments.service';
import { Room, RoomStatus } from '../../apartments/entities/room.entity';
import { Tenant } from '../../tenants/entities/tenant.entity';
import { CreateLeaseDto } from '../dto/create-lease.dto';
import { ListLeasesQueryDto } from '../dto/list-leases-query.dto';
import { UpdateLeaseDto } from '../dto/update-lease.dto';
import { LeaseFee } from '../entities/lease-fee.entity';
import { Lease, LeaseStatus } from '../entities/lease.entity';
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
      where: { id },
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

  /** 签约前置校验：房间存在且空置、公寓可租、租客存在 */
  async assertSignable(dto: CreateLeaseDto): Promise<{ room: Room }> {
    const room = await this.roomsRepository.findOne({
      where: { id: dto.roomId },
      relations: { apartment: true },
    });
    if (!room) throw new NotFoundException('房间不存在');
    if (room.status !== RoomStatus.VACANT) {
      throw new BadRequestException('仅空置房间可以签约');
    }
    await this.apartmentsService.assertApartmentRentable(room.apartmentId);
    const tenant = await this.tenantsRepository.findOne({
      where: { id: dto.tenantId },
    });
    if (!tenant) throw new NotFoundException('租客不存在');
    return { room };
  }

  /** 创建租约记录（日期对齐 UTC 零点；押金缺省为房租两倍，可覆盖） */
  async createLeaseRecord(
    manager: EntityManager,
    dto: CreateLeaseDto,
  ): Promise<{ lease: Lease; fees: LeaseFee[] }> {
    const status = dto.status ?? LeaseStatus.DRAFT;
    const lease = await manager.getRepository(Lease).save(
      manager.getRepository(Lease).create({
        roomId: dto.roomId,
        tenantId: dto.tenantId,
        startDate: startOfUtcDay(dto.startDate).toDate(),
        endDate: startOfUtcDay(dto.endDate).toDate(),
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
      }),
    );
    const fees = dto.fees?.length
      ? await manager
          .getRepository(LeaseFee)
          .save(dto.fees.map((fee) => ({ ...fee, leaseId: lease.id })))
      : [];
    return { lease, fees };
  }

  /** 房间置占用（签约/激活时由编排层调用） */
  async occupyRoom(manager: EntityManager, roomId: string): Promise<void> {
    await manager.getRepository(Room).update(roomId, {
      status: RoomStatus.OCCUPIED,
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
    return this.getById(id);
  }

  /** 激活前置校验：租约为草稿、房间已空置、公寓可租 */
  async assertActivatable(id: string): Promise<{ lease: Lease }> {
    const lease = await this.leasesRepository.findOne({
      where: { id },
      relations: { fees: true },
    });
    if (!lease) throw new NotFoundException('租约不存在');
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
