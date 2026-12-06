import { Injectable, ConflictException } from '@nestjs/common';
import { EntityManager, FindOperator, Raw } from 'typeorm';
import { businessToday, dateKeyOf } from '../../common/utils/date.util';
import { PropertyRoomRecords } from '../apartments';
import { RoomStatus } from '../apartments/entities/room.entity';
@Injectable()
export class RoomLifecycleService extends PropertyRoomRecords {
  /** 撤回接管前的退房时恢复待经营房间。 */
  async restorePreparingRooms(manager: EntityManager, apartmentId: string) {
    await this.roomRepo(manager).update(
      { apartmentId, status: RoomStatus.EXITED },
      { status: RoomStatus.PENDING_START, vacantSince: null },
    );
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
    await this.recordMoveIn(manager, roomId, pending ? moveInOn : null);
  }

  /** 起租日已到且租约仍占用的房间，在同一条语句中完成入住。 */
  async completeDueMoveIns(manager: EntityManager, day: string) {
    await this.recordDueMoveIns(
      manager,
      Raw<string>(
        (roomId) =>
          `${roomId} IN (SELECT l."roomId" FROM leases l WHERE l."deletedAt" IS NULL AND l."occupiesRoom" AND l."startDate"<=:day)`,
        { day },
      ) as FindOperator<string>,
    );
  }
  /** 作废退租结算时，仅在房间仍为空置时恢复在租状态。 */
  async restoreOccupiedRoom(
    manager: EntityManager,
    roomId: string,
  ): Promise<void> {
    await this.lockRoom(manager, roomId);
    await this.assertNoPaidBooking(manager, roomId);
    await this.restoreVacantRoom(manager, roomId);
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
    if (
      await this.roomRepo(manager).existsBy({
        id: roomId,
        hasOpenBooking: true,
      })
    )
      throw new ConflictException('该房间已有定金预订，请从来源预订签约');
  }
}
