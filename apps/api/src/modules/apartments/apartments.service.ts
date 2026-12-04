import { presentRoom } from './services/room-presentation';
import { WorkOrderAvailabilityService } from '../work-orders';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  ILike,
  In,
  IsNull,
  Not,
  Repository,
} from 'typeorm';
import { ListOptionDto } from '../../common/dto/list-option.dto';
import { PaginatedResult } from '../../common/dto/paginated-result.dto';
import { paginate } from '../../common/utils/paginate';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../master-leases/entities/master-lease.entity';
import {
  Lease,
  OCCUPYING_LEASE_STATUSES,
} from '../leases/entities/lease.entity';
import { CreateApartmentDto } from './dto/create-apartment.dto';
import { ListApartmentOptionsQueryDto } from './dto/list-apartment-options-query.dto';
import { SearchApartmentOptionsQueryDto } from './dto/search-apartment-options.dto';
import { ListApartmentsQueryDto } from './dto/list-apartments-query.dto';
import { UpdateApartmentDto } from './dto/update-apartment.dto';
import { RoomLifecycleService } from './services/room-lifecycle.service';
import {
  Apartment,
  ApartmentStatus,
  EDITABLE_APARTMENT_STATUSES,
  RENTABLE_APARTMENT_STATUSES,
} from './entities/apartment.entity';

/** 根据拿房合同生命周期计算公寓使用权状态。 */
export function computeApartmentStatus(
  masterLeaseStatus: MasterLeaseStatus,
): ApartmentStatus {
  switch (masterLeaseStatus) {
    case MasterLeaseStatus.ACTIVE:
      return ApartmentStatus.OPERATING;
    case MasterLeaseStatus.EXPIRED:
      return ApartmentStatus.PENDING;
    case MasterLeaseStatus.TERMINATED:
      return ApartmentStatus.CLOSED;
  }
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
    private readonly workOrderAvailability: WorkOrderAvailabilityService,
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
    const affectedApartmentIds =
      await this.workOrderAvailability.affectedApartmentIds();
    const blockedRooms = await this.workOrderAvailability.blockedRoomIds();
    return {
      total: result.total,
      items: result.items.map((apartment) => ({
        ...this.withVisibleRooms(apartment, blockedRooms),
        isRenovating: affectedApartmentIds.has(apartment.id),
      })),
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

  /** 按名称和编号继续搜索，避免加载所有公寓或依赖页码。 */
  async searchOptions({ keyword, cursor }: SearchApartmentOptionsQueryDto) {
    const batchSize = 30;
    const search = this.apartmentsRepository
      .createQueryBuilder('apartment')
      .select(['apartment.id', 'apartment.name'])
      .orderBy('apartment.name', 'ASC')
      .addOrderBy('apartment.id', 'ASC')
      .take(batchSize + 1);
    const term = keyword?.trim();
    if (term)
      search.andWhere('apartment.name ILIKE :name', { name: `%${term}%` });
    if (cursor) {
      const decoded = Buffer.from(cursor, 'base64url').toString('utf8');
      const id = decoded.slice(0, 36);
      const name = decoded.slice(36);
      if (!isUUID(id) || !name)
        throw new BadRequestException('公寓搜索游标无效，请重新搜索');
      search.andWhere(
        '(apartment.name, apartment.id) > (:cursorName, :cursorId)',
        {
          cursorName: name,
          cursorId: id,
        },
      );
    }
    const rows = await search.getMany();
    const items = rows.slice(0, batchSize);
    const last = items.at(-1);
    return {
      items,
      nextCursor:
        last && rows.length > batchSize
          ? Buffer.from(last.id + last.name).toString('base64url')
          : undefined,
    };
  }

  /** 创建公寓，名称全局唯一（忽略大小写） */
  async create(data: CreateApartmentDto): Promise<Apartment> {
    await this.assertNameUnique(data.name);
    return this.apartmentsRepository.save(
      this.apartmentsRepository.create(data),
    );
  }

  createImportedApartment(
    manager: EntityManager,
    data: Pick<
      Apartment,
      | 'name'
      | 'address'
      | 'code'
      | 'defaultWaterUnitPrice'
      | 'defaultPowerUnitPrice'
    >,
  ) {
    return manager.getRepository(Apartment).save(data);
  }

  setImportedApartmentCode(manager: EntityManager, id: string, code: string) {
    return manager.getRepository(Apartment).update(id, { code });
  }

  /** 读取公寓详情，有房东查看权限时附上当前拿房合同的房东标识和联系方式。 */
  async getById(id: string, includeLandlord = true): Promise<Apartment> {
    const apartment = await this.apartmentsRepository.findOne({
      where: { id },
      relations: { rooms: true },
    });
    if (!apartment) throw new NotFoundException('公寓不存在');
    apartment.rooms = (apartment.rooms ?? []).filter(
      (room) => !room.importBatchId || room.managedAt,
    );
    if (includeLandlord && apartment.currentMasterLeaseId) {
      const lease = await this.apartmentsRepository.manager.findOne(
        MasterLease,
        {
          where: { id: apartment.currentMasterLeaseId },
          relations: { landlord: true },
          select: { id: true, landlord: { id: true, name: true, phone: true } },
        },
      );
      if (lease?.landlord)
        apartment.landlordContact = {
          id: lease.landlord.id,
          name: lease.landlord.name,
          phone: lease.landlord.phone,
        };
    }
    const blockedRooms = await this.workOrderAvailability.blockedRoomIds();
    apartment.rooms = apartment.rooms.map((room) =>
      presentRoom(room, blockedRooms),
    );
    apartment.isRenovating = (
      await this.workOrderAvailability.affectedApartmentIds()
    ).has(apartment.id);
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

  /** 作废历史退房时只恢复仍未被新合同接管的公寓，防止覆盖新合同使用权。 */
  async restoreCurrentMasterLease(
    apartmentId: string,
    masterLeaseId: string,
    manager: EntityManager,
  ): Promise<void> {
    const result = await this.apartmentRepo(manager).update(
      [
        { id: apartmentId, currentMasterLeaseId: IsNull() },
        { id: apartmentId, currentMasterLeaseId: masterLeaseId },
      ],
      { currentMasterLeaseId: masterLeaseId },
    );
    if (!result.affected)
      throw new ConflictException('公寓已由新合同接管，不能恢复历史合同');
  }

  /** 更新公寓合同生命周期状态 */
  async updateStatus(
    apartmentId: string,
    status: ApartmentStatus,
    manager?: EntityManager,
  ): Promise<void> {
    await this.apartmentRepo(manager).update(apartmentId, { status });
  }

  /** 合同到期时停止新增出租，保留合同指针、现有租客和房间状态。 */
  async expireApartment(
    apartmentId: string,
    masterLeaseId: string,
    manager: EntityManager,
  ): Promise<void> {
    await this.apartmentRepo(manager).update(
      { id: apartmentId, currentMasterLeaseId: masterLeaseId },
      { status: ApartmentStatus.PENDING },
    );
  }

  /**
   * 拿房合同终止：清空当前合同指针、公寓置终态，并防御性释放仍占用房间。
   * 维修/自用房间保持原状态。
   */
  async terminateApartment(
    apartmentId: string,
    manager: EntityManager,
    masterLeaseId: string,
  ): Promise<void> {
    await this.closeManagement(apartmentId, manager, masterLeaseId);
    await this.roomLifecycle.exitRooms(manager, apartmentId);
  }

  /** 关闭运营并保留交割时的实际房态。 */
  async closeManagement(
    apartmentId: string,
    manager: EntityManager,
    masterLeaseId: string,
  ) {
    const result = await this.apartmentRepo(manager).update(
      { id: apartmentId, currentMasterLeaseId: masterLeaseId },
      { currentMasterLeaseId: null, status: ApartmentStatus.CLOSED },
    );
    if (!result.affected)
      throw new ConflictException(
        '公寓已由新合同接管，不能终止历史合同并释放房间',
      );
  }

  /** 根据当前拿房合同重新计算并更新公寓状态 */
  async updateStatusFromMasterLease(
    masterLease: MasterLease,
    manager?: EntityManager,
  ): Promise<void> {
    const status = computeApartmentStatus(masterLease.status);
    await this.updateStatus(masterLease.apartmentId, status, manager);
    if (status === ApartmentStatus.OPERATING) {
      if (manager) {
        await this.roomLifecycle.activateRooms(
          manager,
          masterLease.apartmentId,
        );
      } else {
        await this.dataSource.transaction((tx) =>
          this.roomLifecycle.activateRooms(tx, masterLease.apartmentId),
        );
      }
    }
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
      throw new BadRequestException('拿房合同尚未生效或已到期，无法新增出租');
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

  /** 过滤掉未纳入管理（导入未确认）的房间 */
  private withVisibleRooms(
    apartment: Apartment,
    blockedRooms: string[] = [],
  ): Apartment {
    return {
      ...apartment,
      rooms: (apartment.rooms ?? [])
        .filter((room) => !room.importBatchId || room.managedAt)
        .map((room) => presentRoom(room, blockedRooms)),
    };
  }

  private apartmentRepo(manager?: EntityManager) {
    return manager
      ? manager.getRepository(Apartment)
      : this.apartmentsRepository;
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
