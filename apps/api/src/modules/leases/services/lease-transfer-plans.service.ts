import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { businessToday, dateKeyOf } from '../../../common/utils/date.util';
import { RoomsService } from '../../rental-properties';
import { RoomStatus } from '../../apartments/entities/room.entity';
import { LeaseTransferPlanDto } from '../dto/lease-transfer-plan.dto';
import { Lease, canSettleLease } from '../entities/lease.entity';
import { isImportedLeaseManaged } from '../entities/import-handover';

@Injectable()
export class LeaseTransferPlansService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly rooms: RoomsService,
  ) {}
  /** 登记意向，将原租约、换房日和目标房间关联到换房计划。 */
  schedule(leaseId: string, plan: LeaseTransferPlanDto) {
    return this.dataSource.transaction(async (manager) => {
      const lease = await lockTransferLease(manager, leaseId);
      if (
        !canSettleLease(lease) ||
        !isImportedLeaseManaged(lease.importHandover)
      )
        throw new BadRequestException('当前租约不能登记换房');
      if (lease.plannedTransferDate)
        throw new BadRequestException('已登记换房，请先取消原计划');
      // 退租计划独立存储，等到租约行锁后用新快照检查并发登记。
      if (lease.checkoutPlan)
        throw new BadRequestException('已登记退租，请先取消退租计划');
      if (
        plan.handoverDate < businessToday() ||
        plan.handoverDate <= dateKeyOf(lease.startDate)
      )
        throw new BadRequestException('换房日须为今天或以后，且晚于旧房起租日');
      if (lease.roomId === plan.targetRoomId)
        throw new BadRequestException('新房间必须与旧房间不同');
      const available = await this.rooms.listOptions(
        {
          roomId: plan.targetRoomId,
          status: RoomStatus.VACANT,
          availableFrom: plan.handoverDate,
          pageSize: 1,
        },
        manager,
      );
      if (!available.items.length)
        throw new BadRequestException('目标房间当前不可出租');
      await manager.query(
        'INSERT INTO lease_transfer_plans ("leaseId","handoverDate","targetRoomId") VALUES ($1,$2,$3)',
        [leaseId, plan.handoverDate, plan.targetRoomId],
      );
      return plan;
    });
  }

  /** 与结算竞争同一把租约锁，取消只清除待换房标记。 */
  cancel(leaseId: string) {
    return this.dataSource.transaction(async (manager) => {
      const lease = await lockTransferLease(manager, leaseId);
      if (!lease.plannedTransferDate)
        throw new BadRequestException('当前没有待换房计划');
      await manager.query(
        'DELETE FROM lease_transfer_plans WHERE "leaseId"=$1',
        [leaseId],
      );
    });
  }
}

export async function lockTransferLease(
  manager: EntityManager,
  leaseId: string,
) {
  const lease = await manager.getRepository(Lease).findOne({
    where: { id: leaseId },
    select: { id: true },
    lock: { mode: 'pessimistic_write' },
  });
  if (!lease) throw new NotFoundException('原租约不存在');
  return manager.getRepository(Lease).findOneByOrFail({ id: leaseId });
}
