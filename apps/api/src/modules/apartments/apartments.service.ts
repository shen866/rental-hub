import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, ILike, In, Not, Repository } from 'typeorm';
import { ListOptionDto } from '../../common/dto/list-option.dto';
import { PaginatedResult } from '../../common/dto/paginated-result.dto';
import { paginate } from '../../common/utils/paginate';
import {
  EFFECTIVE_MASTER_LEASE_STATUSES,
  MasterLease,
  MasterLeaseStatus,
} from '../master-leases/entities/master-lease.entity';
import {
  Lease,
  OCCUPYING_LEASE_STATUSES,
} from '../leases/entities/lease.entity';
import { CreateApartmentDto } from './dto/create-apartment.dto';
import { ListApartmentOptionsQueryDto } from './dto/list-apartment-options-query.dto';
import { ListApartmentsQueryDto } from './dto/list-apartments-query.dto';
import { UpdateApartmentDto } from './dto/update-apartment.dto';
import { MasterLeaseLifecycleService } from '../master-leases';
import { RoomLifecycleService } from './services/room-lifecycle.service';
import {
  Apartment,
  ApartmentStatus,
  EDITABLE_APARTMENT_STATUSES,
  PricingMode,
  RENTABLE_APARTMENT_STATUSES,
} from './entities/apartment.entity';

dayjs.extend(utc);

/** 根据拿房合同与交付信息计算公寓应处生命周期状态 */
export function computeApartmentStatus(
  masterLeaseStatus: MasterLeaseStatus,
  deliveryDate: Date | null | undefined,
  deliveredAt: Date | null | undefined,
  now: Date,
): ApartmentStatus {
  if (masterLeaseStatus === MasterLeaseStatus.TERMINATED) {
    return ApartmentStatus.TERMINATED;
  }
  if (masterLeaseStatus === MasterLeaseStatus.DRAFT) {
    return ApartmentStatus.DRAFT;
  }
  if (deliveredAt) {
    return ApartmentStatus.DELIVERED;
  }
  const today = dayjs.utc(now).format('YYYY-MM-DD');
  const delivery = deliveryDate
    ? dayjs.utc(deliveryDate).format('YYYY-MM-DD')
    : null;
  if (!delivery || delivery <= today) {
    return ApartmentStatus.DELIVERY_OVERDUE;
  }
  return ApartmentStatus.PENDING_DELIVERY;
}

/** 公寓管理 */
@Injectable()
export class ApartmentsService {
  constructor(
    @InjectRepository(Apartment)
    private readonly apartmentsRepository: Repository<Apartment>,
    @InjectRepository(Lease)
    private readonly leasesRepository: Repository<Lease>,
    private readonly dataSource: DataSource,
    private readonly roomLifecycle: RoomLifecycleService,
    private readonly masterLeaseLifecycle: MasterLeaseLifecycleService,
  ) {}

  /** 分页列出公寓（含可见房间） */
  async list(
    query: ListApartmentsQueryDto,
  ): Promise<PaginatedResult<Apartment>> {
    const status = query.status ? { status: query.status } : {};
    // 关键词命中名称或地址任一项即算匹配
    const where = query.keyword
      ? [
          { ...status, name: ILike(`%${query.keyword}%`) },
          { ...status, address: ILike(`%${query.keyword}%`) },
        ]
      : status;
    const result = await paginate(
      this.apartmentsRepository,
      { where, relations: { rooms: true }, order: { createdAt: 'DESC' } },
      query.page,
      query.pageSize,
    );
    return {
      total: result.total,
      items: result.items.map((apartment) => this.withVisibleRooms(apartment)),
    };
  }

  /** 公寓字典（下拉框/筛选器用，仅 id + name，分页） */
  async listOptions(
    query: ListApartmentOptionsQueryDto,
  ): Promise<PaginatedResult<ListOptionDto>> {
    return paginate(
      this.apartmentsRepository,
      {
        select: { id: true, name: true },
        where: query.keyword ? { name: ILike(`%${query.keyword}%`) } : {},
        order: { name: 'ASC' },
      },
      query.page,
      query.pageSize,
    );
  }

  /** 过滤掉未纳入管理（导入未确认）的房间 */
  private withVisibleRooms(apartment: Apartment): Apartment {
    return {
      ...apartment,
      rooms: (apartment.rooms ?? []).filter(
        (room) => !room.importBatchId || room.managedAt,
      ),
    };
  }

  /** 创建公寓，名称全局唯一（忽略大小写） */
  async create(data: CreateApartmentDto): Promise<Apartment> {
    await this.assertNameUnique(data.name);
    return this.apartmentsRepository.save(
      this.apartmentsRepository.create({
        ...data,
        pricingMode:
          data.pricingMode ?? PricingMode.UTILITY_MARGIN_AND_MANAGEMENT_FEE,
      } as Partial<Apartment>),
    );
  }

  /** 按 ID 获取公寓 */
  async getById(id: string): Promise<Apartment> {
    const apartment = await this.apartmentsRepository.findOne({
      where: { id },
      relations: { rooms: true },
    });
    if (!apartment) throw new NotFoundException('公寓不存在');
    apartment.rooms = (apartment.rooms ?? []).filter(
      (room) => !room.importBatchId || room.managedAt,
    );
    return apartment;
  }

  /** 更新公寓信息 */
  async update(id: string, data: UpdateApartmentDto): Promise<void> {
    const apartment = await this.getById(id);
    if (data.name && data.name !== apartment.name) {
      await this.assertNameUnique(data.name, id);
    }
    await this.apartmentsRepository.update(id, data);
  }

  private apartmentRepo(manager?: EntityManager) {
    return manager
      ? manager.getRepository(Apartment)
      : this.apartmentsRepository;
  }

  /** 由拿房合同编排写入/清空当前生效拿房合同 */
  async setCurrentMasterLease(
    apartmentId: string,
    masterLeaseId: string | null,
    manager?: EntityManager,
  ): Promise<void> {
    await this.apartmentRepo(manager).update(apartmentId, {
      currentMasterLeaseId: masterLeaseId,
    });
  }

  /** 更新公寓合同/交付生命周期状态 */
  async updateStatus(
    apartmentId: string,
    status: ApartmentStatus,
    manager?: EntityManager,
  ): Promise<void> {
    await this.apartmentRepo(manager).update(apartmentId, { status });
  }

  /**
   * 拿房合同终止：清空当前合同指针、公寓置终态，并防御性释放仍占用房间。
   * 维修/自用房间保持原状态。
   */
  async terminateApartment(
    apartmentId: string,
    manager: EntityManager,
  ): Promise<void> {
    await this.apartmentRepo(manager).update(apartmentId, {
      currentMasterLeaseId: null,
      status: ApartmentStatus.TERMINATED,
    });
    await this.roomLifecycle.exitRooms(manager, apartmentId);
  }

  /** 根据当前拿房合同重新计算并更新公寓状态 */
  async updateStatusFromMasterLease(
    masterLease: MasterLease,
    manager?: EntityManager,
  ): Promise<void> {
    const status = computeApartmentStatus(
      masterLease.status,
      masterLease.deliveryDate,
      masterLease.deliveredAt,
      new Date(),
    );
    await this.updateStatus(masterLease.apartmentId, status, manager);
    if (status === ApartmentStatus.DELIVERED) {
      if (manager) {
        await this.roomLifecycle.deliverRooms(manager, masterLease.apartmentId);
      } else {
        await this.dataSource.transaction((tx) =>
          this.roomLifecycle.deliverRooms(tx, masterLease.apartmentId),
        );
      }
    }
  }

  /** 确认实际交付：锁后重检上游合同与公寓指针，再同步合同、公寓和房间。 */
  async deliver(apartmentId: string, manager?: EntityManager): Promise<void> {
    const initial = await this.apartmentRepo(manager).findOne({
      where: { id: apartmentId },
    });
    if (!initial) throw new NotFoundException('公寓不存在');
    if (!initial.currentMasterLeaseId) {
      throw new BadRequestException('公寓无生效拿房合同，无法确认交付');
    }

    const execute = async (m: EntityManager) => {
      // 锁顺序与激活/续租一致：先拿房合同，再公寓，最后房间。
      const masterLease = await m.getRepository(MasterLease).findOne({
        where: { id: initial.currentMasterLeaseId! },
        lock: { mode: 'pessimistic_write' },
      });
      if (
        !masterLease ||
        !EFFECTIVE_MASTER_LEASE_STATUSES.includes(masterLease.status)
      ) {
        throw new BadRequestException('当前拿房合同已失效，无法确认交付');
      }
      const apartment = await this.apartmentRepo(m).findOne({
        where: { id: apartmentId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!apartment) throw new NotFoundException('公寓不存在');
      if (apartment.currentMasterLeaseId !== masterLease.id) {
        throw new BadRequestException('公寓当前拿房合同已变化，请刷新后重试');
      }
      if (
        apartment.status !== ApartmentStatus.PENDING_DELIVERY &&
        apartment.status !== ApartmentStatus.DELIVERY_OVERDUE
      ) {
        throw new BadRequestException('仅待交付或交付逾期公寓可以确认交付');
      }
      await this.masterLeaseLifecycle.markDelivered(
        m,
        masterLease.id,
        new Date(),
      );
      await this.apartmentRepo(m).update(apartmentId, {
        status: ApartmentStatus.DELIVERED,
      });
      await this.roomLifecycle.deliverRooms(m, apartmentId);
    };
    if (manager) return execute(manager);
    await this.dataSource.transaction(execute);
  }

  /** 校验公寓当前是否允许维护房间 */
  async assertApartmentEditable(
    apartmentId: string,
    manager?: EntityManager,
  ): Promise<Apartment> {
    const apartment = await this.apartmentRepo(manager).findOne({
      where: { id: apartmentId },
    });
    if (!apartment) throw new NotFoundException('公寓不存在');
    if (!EDITABLE_APARTMENT_STATUSES.includes(apartment.status)) {
      throw new BadRequestException('当前公寓状态不允许维护房间');
    }
    return apartment;
  }

  /** 校验公寓当前是否允许出租 */
  async assertApartmentRentable(
    apartmentId: string,
    manager?: EntityManager,
  ): Promise<Apartment> {
    const apartment = await this.apartmentRepo(manager).findOne({
      where: { id: apartmentId },
    });
    if (!apartment) throw new NotFoundException('公寓不存在');
    if (!RENTABLE_APARTMENT_STATUSES.includes(apartment.status)) {
      throw new BadRequestException('当前公寓尚未交付，无法出租');
    }
    return apartment;
  }

  /** 删除公寓（软删）；存在生效租约时拒绝 */
  async remove(id: string): Promise<void> {
    await this.getById(id);
    const activeLeases = await this.leasesRepository.count({
      where: {
        room: { apartmentId: id },
        status: In(OCCUPYING_LEASE_STATUSES),
      },
    });
    if (activeLeases > 0) {
      throw new BadRequestException('公寓内存在生效中的租约，无法删除');
    }
    await this.apartmentsRepository.softDelete(id);
  }

  /** 校验公寓名称全局唯一 */
  private async assertNameUnique(
    name: string,
    excludeId?: string,
  ): Promise<void> {
    const duplicates = await this.apartmentsRepository.count({
      where: {
        name: ILike(name),
        ...(excludeId ? { id: Not(excludeId) } : {}),
      },
    });
    if (duplicates > 0) throw new ConflictException('公寓名称已存在');
  }
}
