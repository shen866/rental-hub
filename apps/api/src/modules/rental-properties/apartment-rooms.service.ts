import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, ILike, IsNull, Not } from 'typeorm';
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
  create(actor: ApartmentActor, roomNo: string) {
    return this.db.transaction(async (manager) => {
      const { apartmentId, membershipId } = await this.sessions.lock(
        manager,
        actor,
        PERMISSIONS.ROOM_MANAGE,
      );
      const [room] = await this.rooms.createRooms(manager, apartmentId, [
        { roomNo: roomNo.trim() },
      ]);
      if (!room) throw new ConflictException('房间号已存在');
      await this.audit.record(
        {
          scope: 'apartment',
          apartmentId,
          membershipId,
          actorId: actor.id,
          action: 'room.create',
          targetId: room.id,
        },
        manager,
      );
      return this.findRoom(manager, apartmentId, room.id);
    });
  }

  /** 混入非当前公寓的房间时回滚整批挂牌价修改及其审计。 */
  updateRents(actor: ApartmentActor, dto: RoomRentsDto) {
    return this.db.transaction(async (manager) => {
      const { apartmentId, membershipId } = await this.sessions.lock(
        manager,
        actor,
        PERMISSIONS.ROOM_MANAGE,
      );
      await this.apartments.assertApartmentEditable(apartmentId, manager);
      for (const { id, targetRent } of dto.rooms) {
        const room = await this.findRoom(manager, apartmentId, id);
        await this.lifecycle.saveManualEdit(room, { targetRent }, manager);
        await this.audit.record(
          {
            scope: 'apartment',
            apartmentId,
            membershipId,
            actorId: actor.id,
            action: 'room.target-rent',
            targetId: id,
            details: { before: room.targetRent, targetRent },
          },
          manager,
        );
      }
      return { success: true };
    });
  }
}
