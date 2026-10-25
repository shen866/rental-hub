import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager, In } from 'typeorm';
import { businessDateStart, startOfDay } from '../../../common/utils/date.util';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import {
  EFFECTIVE_MASTER_LEASE_STATUSES,
  MasterLease,
  MasterLeaseStatus,
} from '../entities/master-lease.entity';

/**
 * 拿房合同生命周期：强制清退任务的状态流转与终止、结算作废后的恢复。
 * 拿房合同状态只由本服务或 MasterLeasesService 的状态机方法写入。
 */
@Injectable()
export class MasterLeaseLifecycleService {
  constructor(private readonly outbox: OutboxPublisher) {}

  /** 创建强制清退任务时进入 TERMINATING；仅 ACTIVE/EXPIRED 可进入。 */
  async startTermination(
    manager: EntityManager,
    masterLeaseId: string,
  ): Promise<void> {
    const result = await manager.getRepository(MasterLease).update(
      {
        id: masterLeaseId,
        status: In(EFFECTIVE_MASTER_LEASE_STATUSES),
      },
      { status: MasterLeaseStatus.TERMINATING },
    );
    if (!result.affected) {
      throw new BadRequestException('仅生效中的拿房合同可以强制清退');
    }
  }

  /**
   * 完成终止：ACTIVE/EXPIRED/TERMINATING → TERMINATED，并发布 MasterLeaseTerminated。
   * 已是 TERMINATED 时幂等返回（供任务重试恢复），不重复发布事件。
   */
  async completeTermination(
    manager: EntityManager,
    masterLeaseId: string,
  ): Promise<void> {
    const result = await manager.getRepository(MasterLease).update(
      {
        id: masterLeaseId,
        status: In([
          ...EFFECTIVE_MASTER_LEASE_STATUSES,
          MasterLeaseStatus.TERMINATING,
        ]),
      },
      { status: MasterLeaseStatus.TERMINATED, terminatedAt: new Date() },
    );
    if (!result.affected) {
      const current = await manager
        .getRepository(MasterLease)
        .findOneBy({ id: masterLeaseId });
      if (current?.status === MasterLeaseStatus.TERMINATED) return;
      throw new BadRequestException('拿房合同当前状态不允许终止');
    }
    await this.outbox.record(
      {
        eventType: DomainEventType.MasterLeaseTerminated,
        aggregateType: AggregateType.MasterLease,
        aggregateId: masterLeaseId,
        payload: { masterLeaseId },
      },
      manager,
    );
  }

  /**
   * 结算作废恢复：TERMINATED/TERMINATING → ACTIVE/EXPIRED（按结束日是否已过）。
   * 返回恢复前状态与公寓 id；不可恢复时返回 null。
   */
  async restoreAfterTerminationVoid(
    manager: EntityManager,
    masterLeaseId: string,
  ): Promise<{
    previousStatus: MasterLeaseStatus;
    apartmentId: string;
  } | null> {
    const masterLease = await manager.getRepository(MasterLease).findOne({
      where: { id: masterLeaseId },
      lock: { mode: 'pessimistic_write' },
    });
    if (
      !masterLease ||
      (masterLease.status !== MasterLeaseStatus.TERMINATED &&
        masterLease.status !== MasterLeaseStatus.TERMINATING)
    ) {
      return null;
    }
    const previousStatus = masterLease.status;
    const restored = startOfDay(masterLease.endDate).isBefore(
      startOfDay(businessDateStart()),
      'day',
    )
      ? MasterLeaseStatus.EXPIRED
      : MasterLeaseStatus.ACTIVE;
    await manager.getRepository(MasterLease).update(masterLease.id, {
      status: restored,
      terminatedAt: null,
    });
    return { previousStatus, apartmentId: masterLease.apartmentId };
  }

  /** 应付出账完成后推进合同出账游标 */
  async advanceBillingCursor(
    manager: EntityManager,
    masterLeaseId: string,
    nextBillingDate: Date,
  ): Promise<void> {
    await manager
      .getRepository(MasterLease)
      .update(masterLeaseId, { nextBillingDate });
  }

  /** 应付作废：仅当游标为空或晚于该出账日时回滚 */
  async resetBillingCursorIfAfter(
    manager: EntityManager,
    masterLeaseId: string,
    billingDate: Date,
  ): Promise<void> {
    await manager
      .getRepository(MasterLease)
      .createQueryBuilder()
      .update()
      .set({ nextBillingDate: billingDate })
      .where('id = :masterLeaseId')
      .andWhere('"nextBillingDate" IS NULL OR "nextBillingDate" > :billingDate')
      .setParameters({ masterLeaseId, billingDate })
      .execute();
  }

  /** 确认实际交付：写入合同 deliveredAt */
  async markDelivered(
    manager: EntityManager,
    masterLeaseId: string,
    deliveredAt: Date,
  ): Promise<void> {
    await manager
      .getRepository(MasterLease)
      .update(masterLeaseId, { deliveredAt });
  }
}
