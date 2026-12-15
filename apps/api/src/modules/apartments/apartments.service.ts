import { ForbiddenException } from '@nestjs/common';
import { businessContext } from '../../shared/database/business-context';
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
import { EntityManager, ILike, Not, Repository } from 'typeorm';
import { ListOptionDto } from '../../common/dto/list-option.dto';
import { PaginatedResult } from '../../common/dto/paginated-result.dto';
import { paginate } from '../../common/utils/paginate';
import { CreateApartmentDto } from './dto/create-apartment.dto';
import { ListApartmentOptionsQueryDto } from './dto/list-apartment-options-query.dto';
import { SearchApartmentOptionsQueryDto } from './dto/search-apartment-options.dto';
import { ListApartmentsQueryDto } from './dto/list-apartments-query.dto';
import { UpdateApartmentDto } from './dto/update-apartment.dto';
import {
  Apartment,
  ApartmentStatus,
  EDITABLE_APARTMENT_STATUSES,
} from './entities/apartment.entity';

/** 公寓管理 */
@Injectable()
export class ApartmentsService {
  constructor(
    @InjectRepository(Apartment)
    private readonly apartmentsRepository: Repository<Apartment>,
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
    if (businessContext.getStore())
      throw new ForbiddenException('请在我的公寓中申请建寓');
    await this.assertNameUnique(data.name);
    const apartment = await this.apartmentsRepository.save(
      this.apartmentsRepository.create(data),
    );
    return {
      ...apartment,
      status: ApartmentStatus.PREPARING,
      currentMasterLeaseId: null,
      canRent: false,
    };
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
    if (businessContext.getStore())
      throw new ForbiddenException('请先选择已建档公寓');
    return manager.getRepository(Apartment).save(data);
  }

  /** 不向当前用户披露占用外部迁入编号的其他公寓信息。 */
  async setImportedApartmentCode(
    manager: EntityManager,
    id: string,
    code: string,
  ) {
    try {
      return await manager.getRepository(Apartment).update(id, { code });
    } catch (error) {
      if (
        error instanceof Error &&
        'constraint' in error &&
        error.constraint === 'uq_apartments_code'
      )
        throw new ConflictException('公寓编号不可用，请核对迁入文件');
      throw error;
    }
  }

  /** 读取公寓档案以及房间的维修状态。 */
  async getById(id: string): Promise<Apartment> {
    const apartment = await this.apartmentsRepository.findOne({
      where: { id },
      relations: { rooms: true },
    });
    if (!apartment) throw new NotFoundException('公寓不存在');
    apartment.rooms = (apartment.rooms ?? []).filter(
      (room) => !room.importBatchId || room.managedAt,
    );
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
    if (!apartment.canRent) {
      throw new BadRequestException('拿房合同尚未生效或已到期，无法新增出租');
    }
    return apartment;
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
