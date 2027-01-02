import { removalImpact, removeApartment } from './apartment-removal';
import type { ApartmentRemovalDto } from './dto/apartment-removal.dto';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, QueryFailedError, type EntityManager } from 'typeorm';
import { AuditService } from '../audit';
import { RoomLifecycleService } from './room-lifecycle.service';
import { deleteOperatingRecords } from './delete-operating-records';

const roots = {
  room: ['rooms', '房间'],
  lease: ['leases', '租约'],
  masterLease: ['master_leases', '拿房合同'],
  tenant: ['tenants', '租客'],
  booking: ['bookings', '预订'],
  workOrder: ['maintenance_work_orders', '工单'],
} as const;

export type OperatingRecord = keyof typeof roots;

@Injectable()
export class OperatingRecordDeletionService {
  constructor(
    private readonly db: DataSource,
    private readonly rooms: RoomLifecycleService,
    private readonly audit: AuditService,
  ) {}

  previewApartment(id: string) {
    return removalImpact(this.db.manager, id);
  }
  async purgeApartment(
    id: string,
    input: ApartmentRemovalDto,
    actorId: string,
  ) {
    await this.inDeletionTransaction(async (manager) => {
      const details = await removeApartment(manager, id, input);
      await this.recordDeletion(manager, 'apartment', id, actorId, details);
    });
  }

  /** 永久删除与房态修复、分摊重算及审计必须一起提交。 */
  async remove(
    target: Exclude<OperatingRecord, 'room'>,
    id: string,
    actorId: string,
  ) {
    await this.inDeletionTransaction(async (manager) => {
      const [table, label] = roots[target];
      const [root] = await manager.query<{ id: string }[]>(
        `SELECT id FROM ${table} WHERE id=$1 FOR UPDATE`,
        [id],
      );
      if (!root) throw new NotFoundException(`${label}不存在`);
      const cashImpact = await deleteOperatingRecords(manager, target, id);
      await this.recordDeletion(manager, target, id, actorId, { cashImpact });
    });
  }

  /** 先锁定并核对整批房间，再统一清理关联数据、重算分摊并逐间审计。 */
  async removeRooms(ids: string[], actorId: string) {
    await this.inDeletionTransaction(async (manager) => {
      const rooms = await manager.query<{ id: string; apartmentId: string }[]>(
        'SELECT id, "apartmentId" FROM rooms WHERE id=ANY($1::uuid[]) AND "deletedAt" IS NULL ORDER BY id FOR UPDATE',
        [ids],
      );
      const apartmentId = rooms[0]?.apartmentId;
      if (
        !apartmentId ||
        rooms.length !== ids.length ||
        rooms.some((room) => room.apartmentId !== apartmentId)
      )
        throw new NotFoundException('部分房间不存在，请刷新后重新选择');
      const cashImpact = await deleteOperatingRecords(manager, 'room', ids);
      await this.rooms.recalculateCostShares(manager, apartmentId);
      // 跨房间的共同支出只在首间审计中记录一次，其余房间引用同一汇总。
      const summaryRoomId = rooms[0].id;
      for (const room of rooms)
        await this.recordDeletion(manager, 'room', room.id, actorId, {
          summaryRoomId,
          roomCount: rooms.length,
          ...(room.id === summaryRoomId && { cashImpact }),
        });
    });
  }

  /** 允许纠正未用于出账、结算或后续抄表的最新读数。 */
  async removeMeterReading(id: string, actorId: string) {
    await this.inDeletionTransaction(async (manager) => {
      const [reading] = await manager.query<{ id: string; blocked: boolean }[]>(
        `SELECT r.id, (r."masterLeaseId" IS NOT NULL OR
           EXISTS (SELECT FROM meter_readings next WHERE next."meterId"=r."meterId"
             AND next.id<>r.id AND next.month>=r.month AND next."deletedAt" IS NULL)
           OR EXISTS (SELECT FROM lease_import_handovers h WHERE r.id IN (h."waterReadingId",h."powerReadingId"))
           OR EXISTS (SELECT FROM checkouts c WHERE c."leaseId"=r."leaseId" OR c."masterLeaseId"::text=r."masterLeaseId")
           OR EXISTS (SELECT FROM bills b JOIN leases l ON l.id=b."leaseId"
             WHERE (l."roomId"=m."roomId" OR l.id=r."leaseId") AND b."meterType"=m.type
               AND b."billingCycleStart">=r.month AND b.confirmation='CONFIRMED')
           OR EXISTS (SELECT FROM expenses e WHERE e."masterLeaseId"::text=r."masterLeaseId"
             AND e."periodStart">=r.month AND (e."billKind"='UTILITY' OR e."billKind" IS NULL))
         ) AS blocked FROM meter_readings r JOIN meters m ON m.id=r."meterId"
         WHERE r.id=$1 AND r."deletedAt" IS NULL FOR UPDATE OF m,r`,
        [id],
      );
      if (!reading) throw new NotFoundException('抄表读数不存在');
      if (reading.blocked)
        throw new ConflictException(
          '仅最新且未用于出账、结算或导入交接的读数可单独删除',
        );
      await manager.query('DELETE FROM meter_readings WHERE id=$1', [id]);
      await this.recordDeletion(manager, 'meterReading', id, actorId);
    });
  }

  /** 并发变更使旧快照失效时，请调用方重新核对目标后再确认。 */
  private async inDeletionTransaction(
    operation: (manager: EntityManager) => Promise<void>,
  ) {
    try {
      await this.db.transaction('SERIALIZABLE', operation);
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const { code } = error.driverError as { code?: string };
        if (code === '40001' || code === '40P01')
          throw new ConflictException('关联记录正在变更，请刷新后重试');
      }
      throw error;
    }
  }

  private async recordDeletion(
    manager: EntityManager,
    target: OperatingRecord | 'meterReading' | 'apartment',
    id: string,
    actorId: string,
    details?: Record<string, unknown>,
  ) {
    await this.audit.record(
      {
        action: `${target}.delete`,
        targetType: target,
        targetId: id,
        actorId,
        details,
      },
      manager,
    );
  }
}
