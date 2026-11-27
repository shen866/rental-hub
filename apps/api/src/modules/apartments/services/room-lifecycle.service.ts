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
import { Room, RoomStatus } from '../entities/room.entity';

@Injectable()
export class RoomLifecycleService {
  constructor(
    @InjectRepository(Room)
    private readonly roomsRepository: Repository<Room>,
    private readonly workOrderAvailability: WorkOrderAvailabilityService,
  ) {}

  private roomRepo(manager?: EntityManager): Repository<Room> {
    return manager ? manager.getRepository(Room) : this.roomsRepository;
  }

  /** 锁定空置单元、检查影响出租的工单，再由租约占用。 */
  async occupyRoomForLease(
    manager: EntityManager,
    roomId: string,
    leaseStart?: Date,
    _leaseEnd?: Date,
  ): Promise<void> {
    const room = await this.lockRoom(manager, roomId);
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
    await this.roomRepo(manager).update(roomId, {
      status: RoomStatus.OCCUPIED,
      vacantSince: null,
    });
  }

  async assertOccupied(manager: EntityManager, roomId: string): Promise<void> {
    const room = await this.lockRoom(manager, roomId);
    if (room.status !== RoomStatus.OCCUPIED)
      throw new ConflictException('房间未被租约占用，不能激活租约');
  }

  /** 现场结清后立即释放为可出租；短时清洁不阻塞签约。 */
  async releaseRoom(manager: EntityManager, roomId: string): Promise<void> {
    const result = await this.roomRepo(manager).update(
      { id: roomId, status: RoomStatus.OCCUPIED },
      {
        status: RoomStatus.VACANT,
        vacantSince: new Date(),
      },
    );
    if (!result.affected) {
      throw new ConflictException('房间当前不在租，不能完成退租');
    }
  }

  /** 作废退租结算时，仅在房间仍为空置时恢复在租状态。 */
  async restoreOccupiedRoom(
    manager: EntityManager,
    roomId: string,
  ): Promise<void> {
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
      { status: RoomStatus.EXITED, vacantSince: null },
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
      importBatchId: string;
    } & RoomCounts,
  ): Promise<void> {
    const repo = this.roomRepo(manager);
    const existing = await repo.findOne({
      where: { apartmentId: data.apartmentId, roomNo: data.roomNo },
      lock: { mode: 'pessimistic_write' },
    });
    if (
      existing?.status === RoomStatus.OCCUPIED &&
      data.status !== RoomStatus.OCCUPIED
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
        data.status === RoomStatus.OCCUPIED &&
        existing?.status !== RoomStatus.OCCUPIED
          ? RoomStatus.VACANT
          : data.status,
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
  ): Promise<void> {
    await this.occupyRoomForLease(manager, roomId);
    await this.roomRepo(manager).update(roomId, { managedAt: new Date() });
  }

  /** 资料编辑只更新档案字段，房态由业务流程维护。 */
  async saveManualEdit(
    room: Room,
    { status, ...details }: Partial<Room>,
  ): Promise<void> {
    if (status !== undefined && status !== room.status) {
      throw new BadRequestException('房态由业务流程更新，不能手动修改');
    }
    if (Object.keys(details).length)
      await this.roomsRepository.update(room.id, details);
  }

  /** 按当前房源的出租单元数平均分摊上游成本。 */
  async recalculateCostShares(
    manager: EntityManager,
    apartmentId: string,
  ): Promise<void> {
    const repo = this.roomRepo(manager);
    const rooms = await repo.find({
      where: { apartmentId, status: Not(RoomStatus.EXITED) },
    });
    if (rooms.length === 0) return;
    const shareRatio = 1 / rooms.length;
    await repo.update({ apartmentId }, { shareRatio });
  }

  private async lockRoom(
    manager: EntityManager,
    roomId: string,
  ): Promise<Room> {
    const room = await this.roomRepo(manager).findOne({
      where: { id: roomId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!room) throw new NotFoundException('房间不存在');
    return room;
  }
}
