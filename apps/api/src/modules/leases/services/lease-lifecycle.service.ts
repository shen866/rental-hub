import type { LeaseCheckoutPlanDto } from '../../../shared/lease-checkout-plan.dto';
import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  DeepPartial,
  EntityManager,
  In,
  LessThan,
  Repository,
  Raw,
} from 'typeorm';
import { businessDateStart, startOfDay } from '../../../common/utils/date.util';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { RoomLifecycleService } from '../../apartments';
import {
  EFFECTIVE_LEASE_STATUSES,
  Lease,
  LeaseStatus,
} from '../entities/lease.entity';

import { LeaseFee } from '../entities/lease-fee.entity';

type ExpirableLease = { status: LeaseStatus; endDate: Date | null };

export type LeaseWithExpiredFlag<T> = T & { hasExpired: boolean };

/**
 * 租约生命周期（到期派生标记 + 到期分流）。
 *
 * 到期分流（F-21 自动续租）：结束日已过的生效租约在每日定时任务里二选一——
 * - 开启自动续租 → 转入「不定期」：清空 endDate，原结束日落 originalEndDate 留痕，状态转为 RENEWING（续约中）；
 * - 关闭自动续租 → 转为 EXPIRED（仍占用房间，出账到退租为止）。
 */
@Injectable()
export class LeaseLifecycleService {
  constructor(
    @InjectRepository(Lease)
    private readonly leasesRepository: Repository<Lease>,
    private readonly dataSource: DataSource,
    private readonly outbox: OutboxPublisher,
    private readonly roomLifecycle: RoomLifecycleService,
  ) {}

  /** 首期账单全额核销后激活租约；部分收款、冲正及其他账单不会触发。 */
  async activateAfterInitialPayment(
    manager: EntityManager,
    leaseId: string,
  ): Promise<void> {
    const lease = await manager.getRepository(Lease).findOne({
      where: { id: leaseId, status: LeaseStatus.PENDING_PAYMENT },
      lock: { mode: 'pessimistic_write' },
    });
    if (!lease) return;
    await this.roomLifecycle.assertOccupied(manager, lease.roomId);
    await manager.getRepository(Lease).update(leaseId, {
      status: LeaseStatus.ACTIVE,
      reservedUntil: null,
    });
    await this.outbox.record(
      {
        eventType: DomainEventType.LeaseActivated,
        aggregateType: AggregateType.Lease,
        aggregateId: leaseId,
        payload: { leaseId },
      },
      manager,
    );
  }

  /** 已过期判定：仅「有固定结束日且已过结束日」的生效租约；不定期租约（endDate 为 null）永不过期 */
  hasExpired(
    lease: ExpirableLease,
    today: Date = businessDateStart(),
  ): boolean {
    if (lease.endDate === null) return false;
    return (
      lease.status === LeaseStatus.ACTIVE &&
      startOfDay(today).isAfter(startOfDay(lease.endDate), 'day')
    );
  }

  withLeaseExpiredFlag<T extends ExpirableLease>(
    leases: T[],
    today: Date = businessDateStart(),
  ): LeaseWithExpiredFlag<T>[] {
    return leases.map((lease) => ({
      ...lease,
      hasExpired: this.hasExpired(lease, today),
    }));
  }

  /** 写入或清除退租意向，调用方持有租约行锁。 */
  async setCheckoutPlan(
    manager: EntityManager,
    leaseId: string,
    checkoutPlan: LeaseCheckoutPlanDto | null,
  ): Promise<void> {
    await manager.getRepository(Lease).update(leaseId, { checkoutPlan });
  }

  /** 完成退租并区分正常到期与提前终止。 */
  async completeTermination(
    manager: EntityManager,
    leaseId: string,
    early = false,
  ): Promise<void> {
    const result = await manager.getRepository(Lease).update(
      { id: leaseId, status: In(EFFECTIVE_LEASE_STATUSES) },
      {
        status: early ? LeaseStatus.TERMINATED_EARLY : LeaseStatus.TERMINATED,
        terminatedAt: new Date(),
        checkoutPlan: null,
      },
    );
    if (!result.affected) {
      throw new BadRequestException('租约当前状态无法完成退租');
    }
    await this.outbox.record(
      {
        eventType: DomainEventType.LeaseTerminated,
        aggregateType: AggregateType.Lease,
        aggregateId: leaseId,
        payload: { leaseId },
      },
      manager,
    );
  }

  /** 建立在住租约快照，起始账期由已校验的接续资料指定。 */
  createImportedLease(
    manager: EntityManager,
    snapshot: Omit<DeepPartial<Lease>, 'id' | 'status' | 'autoRenew'>,
  ) {
    return manager.getRepository(Lease).save({
      ...snapshot,
      autoRenew: true,
      status: LeaseStatus.ACTIVE,
    });
  }

  /** 更新迁入核对时允许调整的租约字段。 */
  updateImportedLease(
    manager: EntityManager,
    id: string,
    changes: Partial<
      Pick<
        Lease,
        | 'note'
        | 'rentAmount'
        | 'endDate'
        | 'waterUnitPrice'
        | 'powerUnitPrice'
        | 'importHandover'
      >
    >,
  ) {
    return manager.getRepository(Lease).update(id, changes);
  }

  addImportedFee(
    manager: EntityManager,
    leaseId: string,
    fee: Pick<LeaseFee, 'type' | 'name' | 'amount'>,
  ) {
    return manager.getRepository(LeaseFee).save({ leaseId, ...fee });
  }

  updateImportedFeeAmount(manager: EntityManager, id: string, amount: number) {
    return manager.getRepository(LeaseFee).update(id, { amount });
  }

  /**
   * 到期自动续租（幂等）：结束日已过且开启自动续租的生效租约 → 转为不定期租约。
   * 不定期租约 endDate 为 null，不会再次命中；停机跨天后补跑同样只处理一次。
   */
  async autoRenewExpiredLeases(
    today: Date = businessDateStart(),
  ): Promise<{ renewedCount: number; leaseIds: string[] }> {
    const candidates = await this.leasesRepository.find({
      where: {
        status: LeaseStatus.ACTIVE,
        autoRenew: true,
        endDate: LessThan(startOfDay(today).toDate()),
      },
      select: { id: true, endDate: true, importHandover: true },
    });
    if (candidates.length === 0) return { renewedCount: 0, leaseIds: [] };

    const renewedAt = new Date();
    const renewedIds: string[] = [];
    await this.dataSource.transaction(async (manager) => {
      for (const candidate of candidates) {
        if (!candidate.endDate) continue;
        if (
          candidate.importHandover &&
          candidate.importHandover.managementStatus !== 'MANAGED'
        )
          continue;
        // 候选读取后可能已退租或续租；仅状态与结束日均未变化时才转不定期。
        const updated = await manager.getRepository(Lease).update(
          {
            id: candidate.id,
            status: LeaseStatus.ACTIVE,
            autoRenew: true,
            endDate: candidate.endDate,
          },
          {
            status: LeaseStatus.RENEWING,
            endDate: null,
            originalEndDate: candidate.endDate,
            autoRenewedAt: renewedAt,
          },
        );
        if (!updated.affected) continue;
        renewedIds.push(candidate.id);
        await this.outbox.record(
          {
            eventType: DomainEventType.LeaseAutoRenewed,
            aggregateType: AggregateType.Lease,
            aggregateId: candidate.id,
            payload: { leaseId: candidate.id },
          },
          manager,
        );
      }
    });

    return {
      renewedCount: renewedIds.length,
      leaseIds: renewedIds,
    };
  }

  /**
   * 到期未续：关闭自动续租且已过结束日的生效租约 → EXPIRED
   * （仍占用房间、继续出账，等待退租结算释放）。
   */
  async expireLeases(
    today: Date = businessDateStart(),
  ): Promise<{ expiredCount: number }> {
    const result = await this.leasesRepository.update(
      {
        status: LeaseStatus.ACTIVE,
        autoRenew: false,
        endDate: LessThan(startOfDay(today).toDate()),
        importHandover: Raw(
          (alias) =>
            `(${alias} IS NULL OR ${alias} @> '{"managementStatus":"MANAGED"}'::jsonb)`,
        ),
      },
      { status: LeaseStatus.EXPIRED },
    );
    return { expiredCount: result.affected ?? 0 };
  }
}
