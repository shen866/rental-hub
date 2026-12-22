import {
  ConflictException,
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, ILike, In, IsNull, Not } from 'typeorm';
import { paginate } from '../../common/utils/paginate';
import {
  ApartmentsService,
  RoomRecordsService,
  PropertyRoomRecords,
} from '../apartments';
import { Room } from '../apartments/entities/room.entity';
import { ApartmentSessionService, type ApartmentActor } from '../identity';
import { PERMISSIONS } from '../identity/permissions.constants';
import { AuditService } from '../audit';
import type {
  ApartmentRoomQueryDto,
  RoomRentsDto,
} from './dto/apartment-room.dto';

const projection = { id: true, roomNo: true, targetRent: true };
function visibleRooms(apartmentId: string) {
  return [
    { apartmentId, importBatchId: IsNull() },
    { apartmentId, managedAt: Not(IsNull()) },
  ];
}

@Injectable()
export class ApartmentRoomsService {
  constructor(
    private readonly db: DataSource,
    private readonly sessions: ApartmentSessionService,
    private readonly apartments: ApartmentsService,
    private readonly rooms: RoomRecordsService,
    private readonly lifecycle: PropertyRoomRecords,
    private readonly audit: AuditService,
  ) {}

  /** 列表和总数共享授权范围，保留待管理的迁入房间不可见规则。 */
  list(actor: ApartmentActor, query: ApartmentRoomQueryDto) {
    return this.db.transaction(async (manager) => {
      const { apartmentId } = await this.sessions.lock(
        manager,
        actor,
        PERMISSIONS.ROOM_VIEW,
      );
      const where = visibleRooms(apartmentId).map((condition) => ({
        ...condition,
        ...(query.keyword ? { roomNo: ILike('%' + query.keyword + '%') } : {}),
      }));
      return paginate(
        manager.getRepository(Room),
        { where, select: projection, order: { roomNo: 'ASC', id: 'ASC' } },
        query.page,
        query.pageSize,
      );
    });
  }

  detail(actor: ApartmentActor, id: string) {
    return this.db.transaction(async (manager) => {
      const { apartmentId } = await this.sessions.lock(
        manager,
        actor,
        PERMISSIONS.ROOM_VIEW,
      );
      return this.findRoom(manager, apartmentId, id);
    });
  }

  private async findRoom(
    manager: EntityManager,
    apartmentId: string,
    id: string,
  ) {
    const room = await manager.findOne(Room, {
      select: projection,
      where: visibleRooms(apartmentId).map((condition) => ({
        ...condition,
        id,
      })),
    });
    if (!room)
      throw new NotFoundException({
        code: 'RESOURCE_NOT_FOUND',
        message: '房间不存在',
      });
    return room;
  }

  /** 新房间及分摊、操作记录一并提交。 */
  create(apartmentId: string, roomNo: string, actorId: string) {
    return this.db.transaction(async (manager) => {
      const [room] = await this.rooms.createRooms(manager, apartmentId, [
        { roomNo: roomNo.trim() },
      ]);
      if (!room) throw new ConflictException('房间号已存在');
      await this.audit.record(
        {
          actorId,
          action: 'room.create',
          details: { apartmentId },
          targetId: room.id,
        },
        manager,
      );
      return this.findRoom(manager, apartmentId, room.id);
    });
  }

  /** 混入非当前公寓的房间时回滚整批挂牌资料修改及其审计。 */
  updateRents(apartmentId: string, dto: RoomRentsDto, actorId: string) {
    return this.db.transaction(async (manager) => {
      await this.apartments.assertApartmentEditable(apartmentId, manager);
      // 先按固定顺序锁定同一公寓的可见房间，整批核对后才修改挂牌资料。
      const ids = dto.rooms.map(({ id }) => id);
      const rooms = await manager.find(Room, {
        select: { ...projection, layout: true, direction: true, area: true },
        where: visibleRooms(apartmentId).map((condition) => ({
          ...condition,
          id: In(ids),
        })),
        order: { id: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      if (rooms.length !== ids.length)
        throw new NotFoundException('房间不存在');
      const changes = new Map(
        dto.rooms.map(({ id, ...values }) => [id.toLowerCase(), values]),
      );
      for (const room of rooms) {
        const { id, layout, direction, area, targetRent } = room;
        const values = changes.get(id)!;
        if (!Object.values(values).some((v) => v !== undefined))
          throw new BadRequestException('请选择要修改的挂牌资料');
        await this.lifecycle.saveManualEdit(room, values, manager);
        const priceOnly =
          values.layout === undefined &&
          values.direction === undefined &&
          values.area === undefined;
        await this.audit.record(
          {
            actorId,
            action: priceOnly ? 'room.target-rent' : 'room.listing',
            targetId: id,
            details: priceOnly
              ? {
                  apartmentId,
                  before: targetRent,
                  targetRent: values.targetRent,
                }
              : {
                  apartmentId,
                  before: { layout, direction, area, targetRent },
                  changes: values,
                },
          },
          manager,
        );
      }
      return { success: true };
    });
  }
}
