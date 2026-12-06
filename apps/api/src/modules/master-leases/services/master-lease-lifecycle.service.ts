import {
  insertMasterLease,
  type MasterLeaseTerms,
} from './master-lease-escalations';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager, In, IsNull } from 'typeorm';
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

  /** 已在履行的合同从接管日对应的账期开始生成应付。 */
  createImportedMasterLease(
    manager: EntityManager,
    snapshot: Omit<MasterLeaseTerms, 'id' | 'status' | 'nextBillingDate'> & {
      billingFromDate: Date;
      endDate: Date;
    },
  ) {
    return insertMasterLease(manager, {
      ...snapshot,
      takenOverAt: new Date(),
      nextBillingDate: snapshot.billingFromDate,
      status: startOfDay(snapshot.endDate).isBefore(businessDateStart(), 'day')
        ? MasterLeaseStatus.EXPIRED
        : MasterLeaseStatus.ACTIVE,
    });
  }

  /** 创建强制清退任务时锁定合同，合同业务状态保持不变。 */
  async startTermination(
    manager: EntityManager,
    masterLeaseId: string,
  ): Promise<void> {
    const result = await manager.getRepository(MasterLease).update(
      {
        id: masterLeaseId,
        status: In(EFFECTIVE_MASTER_LEASE_STATUSES),
        isTerminating: false,
      },
      { isTerminating: true, exitMethod: 'RETURN' },
    );
    if (!result.affected) {
      throw new BadRequestException('仅生效中的拿房合同可以强制清退');
    }
  }

  /**
   * 办结退出并保存最终合同效力，发布 MasterLeaseTerminated。
   * 已是 TERMINATED 时幂等返回（供任务重试恢复），不重复发布事件。
   */
  async completeTermination(
    manager: EntityManager,
    masterLeaseId: string,
    finalStatus = MasterLeaseStatus.TERMINATED,
  ): Promise<void> {
    const result = await manager.getRepository(MasterLease).update(
      {
        id: masterLeaseId,
        terminatedAt: IsNull(),
        status: In(EFFECTIVE_MASTER_LEASE_STATUSES),
      },
      {
        status: finalStatus,
        isTerminating: false,
        terminatedAt: new Date(),
      },
    );
    if (!result.affected) {
      const current = await manager
        .getRepository(MasterLease)
        .findOneBy({ id: masterLeaseId });
      if (
        current?.terminatedAt ||
        current?.status === MasterLeaseStatus.TERMINATED
      )
        return;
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
   * 结算作废恢复：TERMINATED 或清退中的合同 → ACTIVE/EXPIRED（按结束日是否已过）。
   * 返回恢复后的完整合同供公寓重算状态；其他不可恢复状态直接冲突失败。
   */
  async restoreAfterTerminationVoid(
    manager: EntityManager,
    masterLeaseId: string,
  ): Promise<{
    previousStatus: MasterLeaseStatus;
    apartmentId: string;
    restoredMasterLease: MasterLease;
  }> {
    const masterLease = await manager.getRepository(MasterLease).findOne({
      where: { id: masterLeaseId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!masterLease) {
      throw new NotFoundException('拿房合同不存在，无法作废退房');
    }
    if (
      !masterLease.terminatedAt &&
      masterLease.status !== MasterLeaseStatus.TERMINATED &&
      !masterLease.isTerminating
    ) {
      throw new ConflictException('合同当前不允许恢复，不能作废退房');
    }
    const previousStatus = masterLease.status;
    const restoredStatus = startOfDay(masterLease.endDate).isBefore(
      startOfDay(businessDateStart()),
      'day',
    )
      ? MasterLeaseStatus.EXPIRED
      : MasterLeaseStatus.ACTIVE;
    const result = await manager.getRepository(MasterLease).update(
      { id: masterLease.id, status: previousStatus },
      {
        status: restoredStatus,
        terminatedAt: null,
        isTerminating: false,
      },
    );
    if (result.affected !== 1) {
      throw new ConflictException('拿房合同状态已变化，退房作废已回滚');
    }
    return {
      previousStatus,
      apartmentId: masterLease.apartmentId,
      restoredMasterLease: {
        ...masterLease,
        status: restoredStatus,
        terminatedAt: null,
        isTerminating: false,
      },
    };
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
}
