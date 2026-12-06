import { presentRoom } from './services/room-presentation';
import { WorkOrderAvailabilityService } from '../work-orders';
import { startOfDay } from '../../common/utils/date.util';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  FindOptionsWhere,
  ILike,
  In,
  IsNull,
  Not,
  Repository,
} from 'typeorm';
import { PaginatedResult } from '../../common/dto/paginated-result.dto';
import { paginate, resolvePagination } from '../../common/utils/paginate';
import {
  Lease,
  OCCUPYING_LEASE_STATUSES,
} from '../leases/entities/lease.entity';
import { ApartmentsService } from './apartments.service';
import {
  ListRoomOptionsQueryDto,
  RoomOptionDto,
} from './dto/list-room-options-query.dto';
import { ListRoomsQueryDto } from './dto/list-rooms-query.dto';
import { ApartmentStatus } from './entities/apartment.entity';
import { Room, RoomStatus, paidBookingExistsSql } from './entities/room.entity';
import { RoomLifecycleService } from './services/room-lifecycle.service';

@Injectable()
export class RoomsService {
  constructor(
    @InjectRepository(Room)
    private readonly roomsRepository: Repository<Room>,
    private readonly apartmentsService: ApartmentsService,
    private readonly roomLifecycle: RoomLifecycleService,
    private readonly dataSource: DataSource,
    private readonly workOrderAvailability: WorkOrderAvailabilityService,
  ) {}

  /** 分页返回出租与维护状态，签约选房时排除影响出租的未完成工单范围。 */
  async list(query: ListRoomsQueryDto): Promise<PaginatedResult<Room>> {
    const periodBlockedRooms = query.availableFrom
      ? await this.workOrderAvailability.blockedRoomIds(
          startOfDay(query.availableFrom).toDate(),
          startOfDay(query.availableTo ?? query.availableFrom).toDate(),
        )
      : [];
    const where: FindOptionsWhere<Room>[] = [
      { importBatchId: IsNull() },
      { managedAt: Not(IsNull()) },
    ].map((visibility) => ({
      ...visibility,
      ...(query.availableFrom
        ? {
            apartment: { status: ApartmentStatus.OPERATING },
            hasOpenBooking: false,
          }
        : {}),
      ...(periodBlockedRooms.length ? { id: Not(In(periodBlockedRooms)) } : {}),
      ...(query.apartmentId ? { apartmentId: query.apartmentId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.keyword ? { roomNo: ILike(`%${query.keyword}%`) } : {}),
    }));
    const result = await paginate(
      this.roomsRepository,
      { where, relations: { apartment: true }, order: { createdAt: 'DESC' } },
      query.page,
      query.pageSize,
    );
    const blockedIds = await this.workOrderAvailability.blockedRoomIds();
    return {
      ...result,
      items: result.items.map((room) => presentRoom(room, blockedIds)),
    };
  }

  /** 返回签约与筛选使用的出租单元字典。 */
  async listOptions(
    query: ListRoomOptionsQueryDto,
    manager?: EntityManager,
  ): Promise<PaginatedResult<RoomOptionDto>> {
    const { skip, take } = resolvePagination(query.page, query.pageSize);
    const qb = (manager?.getRepository(Room) ?? this.roomsRepository)
      .createQueryBuilder('room')
      .innerJoinAndSelect('room.apartment', 'apartment')
      .where('(room."importBatchId" IS NULL OR room."managedAt" IS NOT NULL)')
      .orderBy('room.createdAt', 'DESC');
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
    const blockedIds = await this.workOrderAvailability.blockedRoomIds(
      query.availableFrom
        ? startOfDay(query.availableFrom).toDate()
        : undefined,
      query.availableTo
        ? startOfDay(query.availableTo).toDate()
        : query.availableFrom
          ? startOfDay(query.availableFrom).toDate()
          : undefined,
      manager,
    );
    if (query.availableFrom)
      qb.andWhere(`NOT ${paidBookingExistsSql('room', !!query.bookingId)}`, {
        bookingId: query.bookingId,
      });
    if (query.availableFrom)
      qb.andWhere('apartment.status = :operatingStatus', {
        operatingStatus: ApartmentStatus.OPERATING,
      });
    if (query.availableFrom && blockedIds.length)
      qb.andWhere('room.id NOT IN (:...blockedIds)', { blockedIds });
    const [rooms, total] = await qb.skip(skip).take(take).getManyAndCount();
    return {
      total,
      items: rooms.map((room) => ({
        isRenovating: blockedIds.includes(room.id),
        hasOpenBooking: !!room.hasOpenBooking,
        id: room.id,
        roomNo: room.roomNo,
        status: room.status,
        apartmentId: room.apartmentId,
        apartmentName: room.apartment?.name ?? '',
        floor: room.floor ?? null,
        area: room.area ?? null,
        targetRent: room.targetRent ?? null,
      })),
    };
  }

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

  /** 批量创建出租单元并在同一事务内重算上游成本分摊比例。 */
  async batchCreate(
    apartmentId: string,
    rooms: Array<Partial<Room>>,
  ): Promise<Room[]> {
    const apartment =
      await this.apartmentsService.assertApartmentEditable(apartmentId);
    const deduped = rooms.filter(
      (room, index) =>
        rooms.findIndex((item) => item.roomNo === room.roomNo) === index,
    );
    const existing = await this.roomsRepository.find({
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

    return this.dataSource.transaction(async (manager) => {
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
    });
  }

  async update(roomId: string, data: Partial<Room>): Promise<void> {
    const room = await this.getById(roomId);
    await this.apartmentsService.assertApartmentEditable(room.apartmentId);
    if (data.roomNo && data.roomNo !== room.roomNo) {
      const duplicates = await this.roomsRepository.count({
        where: { apartmentId: room.apartmentId, roomNo: data.roomNo },
      });
      if (duplicates > 0) throw new ConflictException('房间号已存在');
    }
    await this.roomLifecycle.saveManualEdit(room, data);
  }

  /** 删除未使用单元后重算分摊；有待首款或生效租约时禁止删除。 */
  async remove(roomId: string): Promise<void> {
    const room = await this.getById(roomId);
    await this.apartmentsService.assertApartmentEditable(room.apartmentId);
    await this.dataSource.transaction(async (manager) => {
      const current = await this.roomLifecycle.lockRoom(manager, roomId);
      const activeLeases = await manager.getRepository(Lease).count({
        where: { roomId, status: In(OCCUPYING_LEASE_STATUSES) },
      });
      if (activeLeases > 0 || current.status === RoomStatus.PENDING_MOVE_OUT)
        throw new BadRequestException('该房间存在待首款或生效租约，无法删除');
      await this.roomLifecycle.assertNoPaidBooking(manager, roomId);
      await manager.getRepository(Room).softDelete(roomId);
      await this.roomLifecycle.recalculateCostShares(manager, room.apartmentId);
    });
  }
}
