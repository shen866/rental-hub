import { businessToday, dateKeyOf } from '../../../common/utils/date.util';
import type { RoomCounts } from '../../../shared/room-layout';
import { WorkOrderAvailabilityService } from '../../work-orders';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Not, Repository } from 'typeorm';
import { EFFECTIVE_LEASE_STATUSES } from '../../leases/entities/lease.entity';
import { HELD_ROOM_STATUSES, Room, RoomStatus } from '../entities/room.entity';

@Injectable()
export class RoomLifecycleService {
  constructor(
    @InjectRepository(Room)
    private readonly roomsRepository: Repository<Room>,
    private readonly workOrderAvailability: WorkOrderAvailabilityService,
  ) {}

  /** 锁定空置单元、检查影响出租的工单，再由租约占用。 */
  async occupyRoomForLease(
    manager: EntityManager,
    roomId: string,
    leaseStart?: Date,
    _leaseEnd?: Date,
  ): Promise<void> {
    const room = await this.lockRoom(manager, roomId);
    await this.assertNoPaidBooking(manager, roomId);
    if (
      leaseStart &&
      (
        await this.workOrderAvailability.blockedRoomIds(
          leaseStart,
          undefined,
          manager,
        )
      ).includes(roomId)
    )
      throw new ConflictException('该房间有影响出租的未完成工单，不能出租');
    if (room.status !== RoomStatus.VACANT)
      throw new ConflictException('仅可出租单元可以签约');
    const moveInOn = leaseStart && dateKeyOf(leaseStart);
    const pending = moveInOn && moveInOn > businessToday();
    await this.roomRepo(manager).update(roomId, {
      status: pending ? RoomStatus.PENDING_MOVE_IN : RoomStatus.OCCUPIED,
      handoverOn: pending ? moveInOn : null,
      vacantSince: null,
    });
  }

  async assertOccupied(manager: EntityManager, roomId: string): Promise<void> {
    const room = await this.lockRoom(manager, roomId);
    if (!HELD_ROOM_STATUSES.includes(room.status))
      throw new ConflictException('房间未被租约占用，不能激活租约');
  }

  /** 已结算的未来换房保留旧房至交接日，普通退房结清后立即释放。 */
  async releaseRoom(
    manager: EntityManager,
    roomId: string,
    moveOutOn?: string,
  ): Promise<void> {
    const pending = moveOutOn && moveOutOn > businessToday();
    const result = await this.roomRepo(manager).update(
      { id: roomId, status: In(HELD_ROOM_STATUSES) },
      {
        status: pending ? RoomStatus.PENDING_MOVE_OUT : RoomStatus.VACANT,
        handoverOn: pending ? moveOutOn : null,
        vacantSince: pending ? null : new Date(),
      },
    );
    if (!result.affected) {
      throw new ConflictException('房间当前不在租，不能完成退租');
    }
  }

  /** 租约锁内同步退租意向；撤回时按原起租日恢复入住进度。 */
  async setCheckoutPlanned(
    manager: EntityManager,
    roomId: string,
    startDate: Date,
    planned: boolean,
  ) {
    const moveInOn = dateKeyOf(startDate);
    const pendingMoveIn = !planned && moveInOn > businessToday();
    const result = await this.roomRepo(manager).update(
      { id: roomId, status: In(HELD_ROOM_STATUSES) },
      {
        status: planned
          ? RoomStatus.PENDING_MOVE_OUT
          : pendingMoveIn
            ? RoomStatus.PENDING_MOVE_IN
            : RoomStatus.OCCUPIED,
        handoverOn: pendingMoveIn ? moveInOn : null,
      },
    );
    if (!result.affected) throw new ConflictException('房间占用状态已变化');
  }

  /** 交接日按已失效的旧合同释放房间，停机补跑仍从原交接日计算空置。 */
  async releaseTransferredRoom(
    manager: EntityManager,
    roomId: string,
    effectiveAt: Date,
  ) {
    const result = await this.roomRepo(manager).update(
      { id: roomId, status: RoomStatus.PENDING_MOVE_OUT },
      { status: RoomStatus.VACANT, vacantSince: effectiveAt, handoverOn: null },
    );
    if (!result.affected)
      throw new ConflictException('换房旧约与房间状态不一致');
  }

  /** 更新到达起租日的待入住房间，与对应合同的生效共用事务。 */
  async completeDueMoveIns(manager: EntityManager, day: string) {
    await this.roomRepo(manager)
      .createQueryBuilder()
      .update(Room)
      .set({ status: RoomStatus.OCCUPIED, handoverOn: null, vacantSince: null })
      .where('status = :pending', { pending: RoomStatus.PENDING_MOVE_IN })
      .andWhere(
        `EXISTS (SELECT 1 FROM leases l WHERE l."roomId"=rooms.id AND l."deletedAt" IS NULL
        AND l.status IN (:...statuses) AND l."startDate"<=:day)`,
        { statuses: EFFECTIVE_LEASE_STATUSES, day },
      )
      .execute();
  }

  /** 作废退租结算时，仅在房间仍为空置时恢复在租状态。 */
  async restoreOccupiedRoom(
    manager: EntityManager,
    roomId: string,
  ): Promise<void> {
    await this.lockRoom(manager, roomId);
    await this.assertNoPaidBooking(manager, roomId);
    const result = await this.roomRepo(manager).update(
      { id: roomId, status: RoomStatus.VACANT },
      { status: RoomStatus.OCCUPIED, vacantSince: null },
    );
    if (!result.affected) {
      throw new ConflictException('房间已被重新使用，不能恢复历史租约');
    }
  }

  /** 上游退出后，全部出租单元进入终态。 */
  async exitRooms(manager: EntityManager, apartmentId: string): Promise<void> {
    await this.roomRepo(manager).update(
      { apartmentId, status: Not(RoomStatus.EXITED) },
      { status: RoomStatus.EXITED, vacantSince: null, handoverOn: null },
    );
  }

  /** 作废上游退出时，将未重新使用的单元恢复为可出租。 */
  async restoreExitedRooms(
    manager: EntityManager,
    apartmentId: string,
  ): Promise<void> {
    await this.roomRepo(manager).update(
      { apartmentId, status: RoomStatus.EXITED },
      { status: RoomStatus.VACANT, vacantSince: new Date() },
    );
  }

  /** 拿房合同生效后，待生效单元统一进入可出租状态。 */
  async activateRooms(
    manager: EntityManager,
    apartmentId: string,
  ): Promise<void> {
    const now = new Date();
    await this.roomRepo(manager).update(
      {
        apartmentId,
        status: In([RoomStatus.PENDING_START, RoomStatus.EXITED]),
      },
      { status: RoomStatus.VACANT, vacantSince: now },
    );
  }

  createImportedRoom(
    manager: EntityManager,
    data: {
      apartmentId: string;
      roomNo: string;
      importBatchId: string;
    },
  ): Promise<Room> {
    const repo = this.roomRepo(manager);
    return repo.save(
      repo.create({
        ...data,
        status: RoomStatus.VACANT,
        managedAt: null,
      }),
    );
  }

  /** 迁入时创建或更新出租单元，统一由 apartments 域维护房间事实。 */
  async saveImportedRoom(
    manager: EntityManager,
    data: {
      apartmentId: string;
      roomNo: string;
      status: RoomStatus;
      vacantSince: Date | null;
      handoverOn?: string | null;
      importBatchId: string;
    } & RoomCounts,
  ): Promise<void> {
    const repo = this.roomRepo(manager);
    const existing = await repo.findOne({
      where: { apartmentId: data.apartmentId, roomNo: data.roomNo },
      lock: { mode: 'pessimistic_write' },
    });
    if (
      existing &&
      HELD_ROOM_STATUSES.includes(existing.status) &&
      data.status !== existing.status
    )
      throw new BadRequestException(
        `房间 ${data.roomNo} 已被占用，不能通过迁移更改房态`,
      );
    const values = {
      bedroomCount: data.bedroomCount,
      bathroomCount: data.bathroomCount,
      livingRoomCount: data.livingRoomCount,
      // 新入住由同一事务的租约占用，已有在住房间保留占用。
      status:
        (data.status === RoomStatus.OCCUPIED ||
          data.status === RoomStatus.PENDING_MOVE_IN ||
          (data.status === RoomStatus.PENDING_MOVE_OUT && !data.handoverOn)) &&
        (!existing || !HELD_ROOM_STATUSES.includes(existing.status))
          ? RoomStatus.VACANT
          : data.status,
      handoverOn: data.handoverOn ?? null,
      vacantSince: data.vacantSince,
      importBatchId: data.importBatchId,
      managedAt: new Date(),
    };
    if (existing) await repo.update(existing.id, values);
    else await repo.save({ ...data, ...values });
  }

  async occupyImportedRoom(
    manager: EntityManager,
    roomId: string,
    startDate?: Date,
  ): Promise<void> {
    await this.occupyRoomForLease(manager, roomId, startDate);
    await this.roomRepo(manager).update(roomId, { managedAt: new Date() });
  }

  /** 资料编辑只更新档案字段，房态由业务流程维护。 */
  async saveManualEdit(
    room: Room,
    { status, furnishings, ...details }: Partial<Room>,
  ): Promise<void> {
    if (status !== undefined && status !== room.status) {
      throw new BadRequestException('房态由业务流程更新，不能手动修改');
    }
    if (furnishings === undefined) {
      if (Object.keys(details).length)
        await this.roomsRepository.update(room.id, details);
      return;
    }
    await this.roomsRepository.manager.transaction(async (manager) => {
      await manager
        .getRepository(Room)
        .update(room.id, { ...details, updatedAt: new Date() });
      await manager.query('DELETE FROM room_furnishings WHERE "roomId"=$1', [
        room.id,
      ]);
      if (furnishings?.length)
        await manager.query(
          `INSERT INTO room_furnishings ("roomId",position,name)
          SELECT $1,position,name FROM unnest($2::text[]) WITH ORDINALITY f(name,position)`,
          [room.id, furnishings],
        );
    });
  }

  /** 按当前房源的出租单元数平均分摊上游成本。 */
  async recalculateCostShares(manager: EntityManager, apartmentId: string) {
    await manager.query(
      'SELECT id FROM apartments WHERE id=$1 FOR NO KEY UPDATE',
      [apartmentId],
    );
    const rows: { share: number }[] = await manager.query(
      `WITH changed AS (UPDATE apartments SET "roomCostShare"=COALESCE(
        (SELECT 1::numeric/nullif(count(*),0) FROM rooms WHERE "apartmentId"=$1 AND "deletedAt" IS NULL AND status<>'EXITED'),
        "roomCostShare") WHERE id=$1 RETURNING "roomCostShare") SELECT "roomCostShare"::float8 AS share FROM changed`,
      [apartmentId],
    );
    return rows[0].share;
  }

  private roomRepo(manager?: EntityManager): Repository<Room> {
    return manager ? manager.getRepository(Room) : this.roomsRepository;
  }

  /** 等待行锁后重新查询，让本次检查能看见并发提交的定金。 */
  async assertNoPaidBooking(manager: EntityManager, roomId: string) {
    if (
      await this.roomRepo(manager).existsBy({
        id: roomId,
        hasOpenBooking: true,
      })
    )
      throw new ConflictException('该房间已有定金预订，请从来源预订签约');
  }

  async lockRoom(manager: EntityManager, roomId: string): Promise<Room> {
    const room = await this.roomRepo(manager).findOne({
      where: { id: roomId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!room) throw new NotFoundException('房间不存在');
    return room;
  }
}
