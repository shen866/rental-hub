import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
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
  startOfLeaseDay,
} from './lease-lifecycle.service';

/**
 * 租约域服务：只负责租约自身的规则——校验、状态机、房间占用、CRUD。
 * 跨域的账单编排（签约/激活时建押金账单、初始抄表、生成首期账单）已上移到 use-cases 层，
 * 因此本服务不再依赖 bills 模块。
 */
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

  /** 签约前置校验：房间（本组织 + 空置）与租客（本组织） */
  async assertSignable(
    organizationId: string,
    dto: CreateLeaseDto,
  ): Promise<{ room: Room }> {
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
    return { room };
  }

  /** 在给定事务内写入租约与费用，返回租约（含 id/status）与费用 */
  async createLeaseRecord(
    manager: EntityManager,
    organizationId: string,
    dto: CreateLeaseDto,
  ): Promise<{ lease: Lease; fees: LeaseFee[] }> {
    const status = dto.status ?? LeaseStatus.DRAFT;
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
    return { lease, fees };
  }

  /** 房间置为已租（占用） */
  async occupyRoom(manager: EntityManager, roomId: string): Promise<void> {
    await manager.getRepository(Room).update(roomId, {
      status: RoomStatus.OCCUPIED,
    });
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

  /** 激活前置校验：租约须为 DRAFT，房间须空置 */
  async assertActivatable(
    organizationId: string,
    id: string,
  ): Promise<{ lease: Lease }> {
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
    return { lease };
  }

  /** 在给定事务内把租约置为 ACTIVE，返回携带 ACTIVE 状态的租约（含 fees） */
  async activateLeaseRecord(
    manager: EntityManager,
    lease: Lease,
  ): Promise<Lease> {
    await manager.getRepository(Lease).update(lease.id, {
      status: LeaseStatus.ACTIVE,
    });
    return { ...lease, status: LeaseStatus.ACTIVE };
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
}
