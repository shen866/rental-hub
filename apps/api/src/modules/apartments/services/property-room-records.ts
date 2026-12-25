import { EntityManager, In, Not, Repository } from 'typeorm';
import type { RoomCounts } from '../../../shared/room-layout';
import { WorkOrderAvailabilityService } from '../../work-orders';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { HELD_ROOM_STATUSES, Room, RoomStatus } from '../entities/room.entity';

@Injectable()
export class PropertyRoomRecords {
  constructor(
    @InjectRepository(Room)
    private readonly roomsRepository: Repository<Room>,
    protected readonly workOrderAvailability: WorkOrderAvailabilityService,
  ) {}

  /** 上游退出后，全部房间进入终态。 */
  async exitRooms(manager: EntityManager, apartmentId: string): Promise<void> {
    await this.roomRepo(manager).update(
      { apartmentId, status: Not(RoomStatus.EXITED) },
      { status: RoomStatus.EXITED, vacantSince: null, handoverOn: null },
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

  /** 迁入时创建或更新房间，统一由 apartments 域维护房间事实。 */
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

  /** 资料编辑只更新档案字段，房态由业务流程维护。 */
  async saveManualEdit(
    room: Room,
    { status, furnishings, ...details }: Partial<Room>,
    transaction?: EntityManager,
  ): Promise<void> {
    if (status !== undefined && status !== room.status) {
      throw new BadRequestException('房态由业务流程更新，不能手动修改');
    }
    if (furnishings === undefined) {
      if (Object.keys(details).length)
        await this.roomRepo(transaction).update(room.id, details);
      return;
    }
    await this.roomsRepository.manager.transaction(async (manager) => {
      await manager
        .getRepository(Room)
        .update(room.id, { ...details, updatedAt: () => 'CURRENT_TIMESTAMP' });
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

  /** 按当前房源的房间数平均分摊上游成本。 */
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

  protected roomRepo(manager?: EntityManager): Repository<Room> {
    return manager ? manager.getRepository(Room) : this.roomsRepository;
  }

  async lockRoom(manager: EntityManager, roomId: string): Promise<Room> {
    const room = await this.roomRepo(manager).findOne({
      where: { id: roomId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!room) throw new NotFoundException('房间不存在');
    return room;
  }
  protected async markManaged(manager: EntityManager, id: string) {
    await this.roomRepo(manager).update(id, { managedAt: new Date() });
  }
}
