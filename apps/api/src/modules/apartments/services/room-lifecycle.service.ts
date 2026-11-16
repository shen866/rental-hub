import type { RoomCounts } from '../../../shared/room-layout';
import { RenovationQueryService } from '../../work-orders';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';
import { Room, RoomStatus } from '../entities/room.entity';

/** 不定期租约需检查全部已排期装修，而非只检查起租当天。 */
const OPEN_ENDED_AVAILABILITY_HORIZON = new Date('9999-12-31T00:00:00Z');

@Injectable()
export class RoomLifecycleService {
  constructor(
    @InjectRepository(Room)
    private readonly roomsRepository: Repository<Room>,
    private readonly renovations: RenovationQueryService,
  ) {}

  private roomRepo(manager?: EntityManager): Repository<Room> {
    return manager ? manager.getRepository(Room) : this.roomsRepository;
  }

  /** 创建待首款租约时预定空置单元，预定期间禁止其他签约。 */
  async reserveRoom(
    manager: EntityManager,
    roomId: string,
    reservedUntil: Date | null,
    leaseStart?: Date,
    leaseEnd?: Date,
  ): Promise<void> {
    const room = await this.lockRoom(manager, roomId);
    if (
      leaseStart &&
      (
        await this.renovations.blockedRoomIds(
          leaseStart,
          leaseEnd ?? OPEN_ENDED_AVAILABILITY_HORIZON,
          manager,
        )
      ).includes(roomId)
    )
      throw new ConflictException('该房间在所选租期内有装修工程，不能出租');
    if (room.status !== RoomStatus.VACANT)
      throw new ConflictException('仅可出租单元可以签约');
    await this.roomRepo(manager).update(roomId, {
      status: reservedUntil ? RoomStatus.RESERVED : RoomStatus.OCCUPIED,
      reservedUntil,
      vacantSince: null,
    });
  }

  /** 首期款全部核销后，将已预定单元转为在租。 */
  async occupyReservedRoom(
    manager: EntityManager,
    roomId: string,
  ): Promise<void> {
    const room = await this.lockRoom(manager, roomId);
    if (![RoomStatus.RESERVED, RoomStatus.OCCUPIED].includes(room.status))
      throw new ConflictException('房间未处于待首款或续租占用状态');
    await this.roomRepo(manager).update(roomId, {
      status: RoomStatus.OCCUPIED,
      reservedUntil: null,
      vacantSince: null,
    });
  }

  /** 历史迁入直接建立在住单元，不产生首款流程。 */
  async occupyVacantRoom(
    manager: EntityManager,
    roomId: string,
  ): Promise<void> {
    const room = await this.lockRoom(manager, roomId);
    if (room.status !== RoomStatus.VACANT)
      throw new ConflictException('房间当前不是可出租状态');
    await this.roomRepo(manager).update(roomId, {
      status: RoomStatus.OCCUPIED,
      reservedUntil: null,
      vacantSince: null,
    });
  }

  /** 作废历史待首款合同时释放旧预定；新签合同不使用此流程。 */
  async releaseExpiredReservation(
    manager: EntityManager,
    roomId: string,
  ): Promise<void> {
    const result = await this.roomRepo(manager).update(
      { id: roomId, status: RoomStatus.RESERVED },
      {
        status: RoomStatus.VACANT,
        reservedUntil: null,
        vacantSince: new Date(),
      },
    );
    if (!result.affected) {
      throw new ConflictException('房间预定状态已变化，不能释放');
    }
  }

  /** 现场结清后立即释放为可出租；短时清洁不阻塞签约。 */
  async releaseRoom(manager: EntityManager, roomId: string): Promise<void> {
    const result = await this.roomRepo(manager).update(
      { id: roomId, status: RoomStatus.OCCUPIED },
      {
        status: RoomStatus.VACANT,
        reservedUntil: null,
        vacantSince: new Date(),
      },
    );
    if (!result.affected) {
      throw new ConflictException('房间当前不在租，不能完成退租');
    }
  }

  /** 作废退租结算时，仅在房间仍未被重新预定/出租时恢复在租状态。 */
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
      {
        apartmentId,
        status: In([
          RoomStatus.PENDING_START,
          RoomStatus.VACANT,
          RoomStatus.RESERVED,
          RoomStatus.OCCUPIED,
          RoomStatus.PREPARING,
          RoomStatus.RENOVATING,
        ]),
      },
      { status: RoomStatus.EXITED, reservedUntil: null, vacantSince: null },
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
        status: In([
          RoomStatus.PENDING_START,
          RoomStatus.EXITED,
          RoomStatus.PREPARING,
          RoomStatus.RENOVATING,
        ]),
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
    const existing = await repo.findOneBy({
      apartmentId: data.apartmentId,
      roomNo: data.roomNo,
    });
    const values = {
      bedroomCount: data.bedroomCount,
      bathroomCount: data.bathroomCount,
      livingRoomCount: data.livingRoomCount,
      status: data.status,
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
    await this.occupyVacantRoom(manager, roomId);
    await this.roomRepo(manager).update(roomId, { managedAt: new Date() });
  }

  /** 人工仅可完成退租整备；装修由独立工程控制，不直接改房态。 */
  async saveManualEdit(room: Room, data: Partial<Room>): Promise<void> {
    if (data.status === undefined || data.status === room.status) {
      await this.roomsRepository.update(room.id, data);
      return;
    }
    const allowedTransition =
      room.status === RoomStatus.PREPARING && data.status === RoomStatus.VACANT;
    if (!allowedTransition) {
      throw new BadRequestException(
        '房态只能通过签约、收款、退租或整备完成流转；装修请创建工程',
      );
    }
    // 状态迁移使用数据库当前行作条件，避免与签约、退租并发时互相覆盖。
    const result = await this.roomsRepository.update(
      { id: room.id, status: room.status },
      data,
    );
    if (!result.affected) {
      throw new ConflictException('房态已变化，请刷新后重试');
    }
  }

  /** 按当前房源的出租单元数平均分摊上游成本。 */
  async recalculateCostShares(
    manager: EntityManager,
    apartmentId: string,
  ): Promise<void> {
    const repo = this.roomRepo(manager);
    const rooms = await repo.find({
      where: {
        apartmentId,
        status: In([
          RoomStatus.PENDING_START,
          RoomStatus.VACANT,
          RoomStatus.RESERVED,
          RoomStatus.OCCUPIED,
          RoomStatus.PREPARING,
          RoomStatus.RENOVATING,
        ]),
      },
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
