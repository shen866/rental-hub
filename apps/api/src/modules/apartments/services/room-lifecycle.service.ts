import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { Room, RoomStatus } from '../entities/room.entity';

/**
 * 房间状态唯一写入口：签约/激活占用、退租/拿房终止释放、结算作废恢复、
 * 历史迁入占用与人工编辑都经由此服务；其他域只读房间实体，不再直接写入状态。
 */
@Injectable()
export class RoomLifecycleService {
  constructor(
    @InjectRepository(Room)
    private readonly roomsRepository: Repository<Room>,
  ) {}

  private roomRepo(manager?: EntityManager): Repository<Room> {
    return manager ? manager.getRepository(Room) : this.roomsRepository;
  }

  /**
   * 签约/激活占用：事务内锁定房间行，仅允许 VACANT → OCCUPIED。
   * 并发占用失败抛出 409，调用方事务回滚租约、读数与账单。
   */
  async occupyVacantRoom(
    manager: EntityManager,
    roomId: string,
  ): Promise<void> {
    const room = await this.lockRoom(manager, roomId);
    if (room.status !== RoomStatus.VACANT) {
      throw new ConflictException(
        '房间当前不是空置状态，无法占用，请刷新后重试',
      );
    }
    await this.roomRepo(manager).update(roomId, {
      status: RoomStatus.OCCUPIED,
    });
  }

  /** 退租结算完成释放房间：只释放仍为 OCCUPIED 的房间，不覆盖维修/自用等后续状态。 */
  async releaseRoom(manager: EntityManager, roomId: string): Promise<void> {
    await this.roomRepo(manager).update(
      { id: roomId, status: RoomStatus.OCCUPIED },
      { status: RoomStatus.VACANT },
    );
  }

  /** 结算作废恢复占用：只允许 VACANT → OCCUPIED，避免覆盖新租约、维修或自用。 */
  async restoreOccupiedRoom(
    manager: EntityManager,
    roomId: string,
  ): Promise<void> {
    await this.roomRepo(manager).update(
      { id: roomId, status: RoomStatus.VACANT },
      { status: RoomStatus.OCCUPIED },
    );
  }

  /** 拿房终止批量释放：仅释放仍为 OCCUPIED 的房间，维修/自用房间不动。 */
  async releaseOccupiedRooms(
    manager: EntityManager,
    apartmentId: string,
  ): Promise<void> {
    await this.roomRepo(manager).update(
      { apartmentId, status: RoomStatus.OCCUPIED },
      { status: RoomStatus.VACANT },
    );
  }

  /** 房东侧结算作废批量恢复：仅 VACANT → OCCUPIED（防御性回退，不覆盖维修/自用）。 */
  async restoreVacantRooms(
    manager: EntityManager,
    apartmentId: string,
  ): Promise<void> {
    await this.roomRepo(manager).update(
      { apartmentId, status: RoomStatus.VACANT },
      { status: RoomStatus.OCCUPIED },
    );
  }

  /** 历史迁入新建房间：待补录、空置，记录导入批次，纳入管理前 managedAt 为空。 */
  createImportedRoom(
    manager: EntityManager,
    data: {
      apartmentId: string;
      roomNo: string;
      layout: string;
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

  /** 历史迁入占用：VACANT → OCCUPIED，并写入 managedAt 将房间纳入管理。 */
  async occupyImportedRoom(
    manager: EntityManager,
    roomId: string,
  ): Promise<void> {
    await this.occupyVacantRoom(manager, roomId);
    await this.roomRepo(manager).update(roomId, { managedAt: new Date() });
  }

  /**
   * 人工编辑房间：状态变更沿用既有规则（已租房间不能直接改为空置），
   * 其余字段与状态在同一次更新中写入。
   */
  async saveManualEdit(room: Room, data: Partial<Room>): Promise<void> {
    if (
      room.status === RoomStatus.OCCUPIED &&
      data.status === RoomStatus.VACANT
    ) {
      throw new BadRequestException('已租房间不能直接改为空置，请先办理退租');
    }
    await this.roomsRepository.update(room.id, data);
  }

  /** 事务内锁定房间行；不存在时返回 404，避免把缺失房间误报为冲突。 */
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
