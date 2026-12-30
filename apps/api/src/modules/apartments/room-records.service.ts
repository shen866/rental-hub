import { paginate, resolvePagination } from '../../common/utils/paginate';
import type { ListRoomsQueryDto } from './dto/list-rooms-query.dto';
import type { ListRoomOptionsQueryDto } from './dto/list-room-options-query.dto';
import { presentRoom } from './services/room-presentation';
import { WorkOrderAvailabilityService } from '../work-orders';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  ILike,
  type FindOperator,
  In,
  IsNull,
  Not,
  Repository,
} from 'typeorm';
import { ApartmentsService } from './apartments.service';
import { ApartmentStatus } from './entities/apartment.entity';
import { Room, RoomStatus } from './entities/room.entity';
import { PropertyRoomRecords } from './services/property-room-records';

@Injectable()
export class RoomRecordsService {
  constructor(
    @InjectRepository(Room)
    protected readonly roomsRepository: Repository<Room>,
    private readonly apartmentsService: ApartmentsService,
    private readonly roomLifecycle: PropertyRoomRecords,
    private readonly dataSource: DataSource,
    protected readonly workOrderAvailability: WorkOrderAvailabilityService,
  ) {}

  /** 查询房间并补齐当前出租、维护两个维度。 */
  async getById(roomId: string): Promise<Room> {
    const room = await this.roomsRepository.findOne({
      where: [
        { id: roomId, importBatchId: IsNull() },
        { id: roomId, managedAt: Not(IsNull()) },
      ],
      relations: { apartment: true },
    });
    if (!room) throw new NotFoundException('房间不存在');
    return presentRoom(room, await this.workOrderAvailability.blockedRoomIds());
  }

  /** 批量创建房间并在同一事务内重算上游成本分摊比例。 */
  async batchCreate(
    apartmentId: string,
    rooms: Array<Partial<Room>>,
  ): Promise<Room[]> {
    return this.dataSource.transaction((manager) =>
      this.createRooms(manager, apartmentId, rooms),
    );
  }

  /** 先验证当前经营状态，再在同一事务内建房并重算成本分摊。 */
  async createRooms(
    manager: EntityManager,
    apartmentId: string,
    rooms: Array<Partial<Room>>,
  ): Promise<Room[]> {
    await this.lockRoomNumbers(manager, apartmentId);
    const apartment = await this.apartmentsService.assertApartmentEditable(
      apartmentId,
      manager,
    );
    const deduped = rooms.filter(
      (room, index) =>
        rooms.findIndex((item) => item.roomNo === room.roomNo) === index,
    );
    const existing = await manager.getRepository(Room).find({
      where: {
        apartmentId,
        roomNo: In(deduped.map((room) => room.roomNo as string)),
      },
    });
    const existingNos = new Set(existing.map((room) => room.roomNo));
    const toCreate = deduped.filter(
      (room) => !existingNos.has(room.roomNo as string),
    );
    if (toCreate.length === 0) return [];

    const status =
      apartment.status === ApartmentStatus.OPERATING
        ? RoomStatus.VACANT
        : RoomStatus.PENDING_START;
    const saved = await manager.getRepository(Room).save(
      toCreate.map((room) => ({
        ...room,
        apartmentId,
        status,
      })),
    );
    const furnishings = saved.flatMap((room, index) =>
      (toCreate[index].furnishings ?? []).map((name, pos) => ({
        roomId: room.id,
        position: pos + 1,
        name,
      })),
    );
    if (furnishings.length)
      await manager.query(
        `INSERT INTO room_furnishings ("roomId",position,name)
          SELECT "roomId",position,name FROM jsonb_to_recordset($1::jsonb) f("roomId" uuid,position int,name text)`,
        [JSON.stringify(furnishings)],
      );
    const shareRatio = await this.roomLifecycle.recalculateCostShares(
      manager,
      apartmentId,
    );
    for (const [index, room] of saved.entries()) {
      room.furnishings = toCreate[index].furnishings ?? [];
      room.shareRatio = shareRatio;
    }
    return saved;
  }

  /** 建房和更改房号共用公寓级锁，先于公寓及房间行锁获取。 */
  private async lockRoomNumbers(manager: EntityManager, apartmentId: string) {
    await manager.query(
      'SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))',
      ['create-rooms:' + apartmentId.toLowerCase()],
    );
  }

  async update(roomId: string, data: Partial<Room>): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const rooms = manager.getRepository(Room);
      // 首次读取只定位公寓，持锁后再验证归属、接管状态及房态。
      const target = await rooms.findOne({
        where: { id: roomId },
        select: { apartmentId: true },
      });
      if (!target) throw new NotFoundException('房间不存在');
      const { apartmentId } = target;
      if (data.roomNo !== undefined)
        await this.lockRoomNumbers(manager, apartmentId);
      await this.apartmentsService.assertApartmentEditable(
        apartmentId,
        manager,
      );
      const room = await rooms.findOne({
        where: [
          { id: roomId, apartmentId, importBatchId: IsNull() },
          { id: roomId, apartmentId, managedAt: Not(IsNull()) },
        ],
        lock: { mode: 'pessimistic_write' },
      });
      if (!room) throw new NotFoundException('房间不存在');
      if (data.roomNo !== undefined && data.roomNo !== room.roomNo) {
        const duplicates = await rooms.count({
          where: { apartmentId, roomNo: data.roomNo },
        });
        if (duplicates > 0) throw new ConflictException('房间号已存在');
      }
      await this.roomLifecycle.saveManualEdit(room, data, manager);
    });
  }

  protected managedRoomsPage(
    query: ListRoomsQueryDto,
    eligibleIds?: FindOperator<string>,
  ) {
    const filters = {
      ...(eligibleIds ? { id: eligibleIds } : {}),
      ...(query.apartmentId ? { apartmentId: query.apartmentId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.keyword ? { roomNo: ILike('%' + query.keyword + '%') } : {}),
    };
    return paginate(
      this.roomsRepository,
      {
        where: [
          { ...filters, importBatchId: IsNull() },
          { ...filters, managedAt: Not(IsNull()) },
        ],
        relations: { apartment: true },
        order: { createdAt: 'DESC', id: 'ASC' },
      },
      query.page,
      query.pageSize,
    );
  }
  protected managedRoomOptions(
    query: ListRoomOptionsQueryDto,
    eligibleIds?: FindOperator<string>,
    manager?: EntityManager,
  ) {
    const { skip, take } = resolvePagination(query.page, query.pageSize);
    const qb = (manager?.getRepository(Room) ?? this.roomsRepository)
      .createQueryBuilder('room')
      .innerJoinAndSelect('room.apartment', 'apartment')
      .where('(room."importBatchId" IS NULL OR room."managedAt" IS NOT NULL)')
      .orderBy('room.createdAt', 'DESC')
      .addOrderBy('room.roomNo', 'ASC')
      .addOrderBy('room.id', 'ASC');
    if (query.roomId)
      qb.andWhere('room.id = :roomId', { roomId: query.roomId });
    if (query.apartmentId)
      qb.andWhere('room."apartmentId" = :apartmentId', {
        apartmentId: query.apartmentId,
      });
    if (query.status)
      qb.andWhere('room.status = :status', { status: query.status });
    if (query.keyword)
      qb.andWhere('room."roomNo" ILIKE :roomNo', {
        roomNo: `%${query.keyword}%`,
      });

    if (eligibleIds) qb.andWhere({ id: eligibleIds });
    return qb.skip(skip).take(take).getManyAndCount();
  }
}
