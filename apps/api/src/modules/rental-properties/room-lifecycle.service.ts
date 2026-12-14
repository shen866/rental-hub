import { bookedRoomIds } from './open-bookings';
import { Injectable, ConflictException } from '@nestjs/common';
import { EntityManager, In, Raw } from 'typeorm';
import { businessToday, dateKeyOf } from '../../common/utils/date.util';
import { PropertyRoomRecords } from '../apartments';
import {
  RoomStatus,
  HELD_ROOM_STATUSES,
} from '../apartments/entities/room.entity';
@Injectable()
export class RoomLifecycleService extends PropertyRoomRecords {
  /** 撤回接管前的退房时恢复待经营房间。 */
  async restorePreparingRooms(manager: EntityManager, apartmentId: string) {
    await this.roomRepo(manager).update(
      { apartmentId, status: RoomStatus.EXITED },
      { status: RoomStatus.PENDING_START, vacantSince: null },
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

  async assertOccupied(manager: EntityManager, roomId: string): Promise<void> {
    const room = await this.lockRoom(manager, roomId);
    if (!HELD_ROOM_STATUSES.includes(room.status))
      throw new ConflictException('房间未被租约占用，不能激活租约');
  }

  /** 换房或退房结算完成后立即释放旧房。 */
  async releaseRoom(manager: EntityManager, roomId: string): Promise<void> {
    const result = await this.roomRepo(manager).update(
      { id: roomId, status: In(HELD_ROOM_STATUSES) },
      {
        status: RoomStatus.VACANT,
        handoverOn: null,
        vacantSince: new Date(),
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

  /** 锁定空置单元、检查影响出租的工单，再由租约占用。 */
  async occupyRoomForLease(
    manager: EntityManager,
    roomId: string,
    leaseStart?: Date,
    _leaseEnd?: Date,
  ): Promise<void> {
    const room = await this.lockRoom(manager, roomId);
    await this.assertNoPaidBooking(manager, roomId);
    const reserved = await manager.query<unknown[]>(
      'SELECT 1 FROM lease_transfer_plans WHERE "targetRoomId"=$1',
      [roomId],
    );
    if (reserved.length) throw new ConflictException('该房间已为换房预留');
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
      throw new ConflictException('仅空置房间可以签约');
    const moveInOn = leaseStart && dateKeyOf(leaseStart);
    const pending = moveInOn && moveInOn > businessToday();
    await this.roomRepo(manager).update(roomId, {
      status: pending ? RoomStatus.PENDING_MOVE_IN : RoomStatus.OCCUPIED,
      handoverOn: pending ? moveInOn : null,
      vacantSince: null,
    });
  }

  /** 合同录入更正只改尚未入住的交接日期。 */
  async correctScheduledMoveIn(
    manager: EntityManager,
    id: string,
    start: string,
  ) {
    await this.roomRepo(manager).update(
      { id, status: RoomStatus.PENDING_MOVE_IN },
      { handoverOn: start },
    );
  }

  /** 起租日已到且租约仍占用的房间，在同一条语句中完成入住。 */
  async completeDueMoveIns(manager: EntityManager, day: string) {
    await this.roomRepo(manager).update(
      {
        status: RoomStatus.PENDING_MOVE_IN,
        id: Raw<string>(
          (roomId) =>
            `${roomId} IN (SELECT l."roomId" FROM leases l WHERE l."deletedAt" IS NULL AND l."occupiesRoom" AND l."startDate"<=:day)`,
          { day },
        ),
      },
      { status: RoomStatus.OCCUPIED, handoverOn: null, vacantSince: null },
    );
  }
  /** 作废退租结算时，仅在房间仍为空置时恢复在租状态。 */
  async restoreOccupiedRoom(
    manager: EntityManager,
    roomId: string,
  ): Promise<void> {
    await this.lockRoom(manager, roomId);
    await this.assertNoPaidBooking(manager, roomId);
    const reserved = await manager.query<unknown[]>(
      'SELECT 1 FROM lease_transfer_plans WHERE "targetRoomId"=$1',
      [roomId],
    );
    if (reserved.length) throw new ConflictException('该房间已为换房预留');
    const result = await this.roomRepo(manager).update(
      { id: roomId, status: RoomStatus.VACANT },
      { status: RoomStatus.OCCUPIED, vacantSince: null },
    );
    if (!result.affected)
      throw new ConflictException('房间已被重新使用，不能恢复历史租约');
  }
  async occupyImportedRoom(
    manager: EntityManager,
    roomId: string,
    startDate?: Date,
  ): Promise<void> {
    await this.occupyRoomForLease(manager, roomId, startDate);
    await this.markManaged(manager, roomId);
  }

  /** 等待行锁后重新查询，让本次检查能看见并发提交的定金。 */
  async assertNoPaidBooking(manager: EntityManager, roomId: string) {
    if ((await bookedRoomIds(manager, [roomId])).has(roomId))
      throw new ConflictException('该房间已有定金预订，请从来源预订签约');
  }
}
