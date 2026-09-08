import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { DataSource, LessThan, Repository, Raw } from 'typeorm';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { Lease, LeaseStatus } from '../entities/lease.entity';

dayjs.extend(utc);

export const startOfLeaseDay = (date: Date | string) =>
  dayjs.utc(date).startOf('day');

type ExpirableLease = { status: LeaseStatus; endDate: Date | null };

export type LeaseWithExpiredFlag<T> = T & { hasExpired: boolean };

/**
 * 租约生命周期（到期派生标记 + 到期分流）。
 *
 * 到期分流（F-21 自动续租）：结束日已过的生效租约在每日定时任务里二选一——
 * - 开启自动续租 → 转入「不定期」：清空 endDate，原结束日落 originalEndDate 留痕，状态保持 ACTIVE；
 * - 关闭自动续租 → 转为 EXPIRED（仍占用房间，出账到退租为止）。
 */
@Injectable()
export class LeaseLifecycleService {
  constructor(
    @InjectRepository(Lease)
    private readonly leasesRepository: Repository<Lease>,
    private readonly dataSource: DataSource,
    private readonly outbox: OutboxPublisher,
  ) {}

  /** 已过期判定：仅「有固定结束日且已过结束日」的生效租约；不定期租约（endDate 为 null）永不过期 */
  hasExpired(lease: ExpirableLease, today: Date = new Date()): boolean {
    if (lease.endDate === null) return false;
    return (
      lease.status === LeaseStatus.ACTIVE &&
      startOfLeaseDay(today).isAfter(startOfLeaseDay(lease.endDate), 'day')
    );
  }

  withLeaseExpiredFlag<T extends ExpirableLease>(
    leases: T[],
    today: Date = new Date(),
  ): LeaseWithExpiredFlag<T>[] {
    return leases.map((lease) => ({
      ...lease,
      hasExpired: this.hasExpired(lease, today),
    }));
  }

  /**
   * 到期自动续租（幂等）：结束日已过且开启自动续租的生效租约 → 转为不定期租约。
   * 不定期租约 endDate 为 null，不会再次命中；停机跨天后补跑同样只处理一次。
   */
  async autoRenewExpiredLeases(
    today: Date = new Date(),
  ): Promise<{ renewedCount: number; leaseIds: string[] }> {
    const candidates = await this.leasesRepository.find({
      where: {
        status: LeaseStatus.ACTIVE,
        autoRenew: true,
        endDate: LessThan(startOfLeaseDay(today).toDate()),
      },
      select: { id: true, endDate: true, importHandover: true },
    });
    if (candidates.length === 0) return { renewedCount: 0, leaseIds: [] };

    const renewedAt = new Date();
    await this.dataSource.transaction(async (manager) => {
      for (const candidate of candidates) {
        if (
          candidate.importHandover &&
          candidate.importHandover.managementStatus !== 'MANAGED'
        )
          continue;
        await manager.getRepository(Lease).update(candidate.id, {
          endDate: null,
          originalEndDate: candidate.endDate,
          autoRenewedAt: renewedAt,
        });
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
      renewedCount: candidates.length,
      leaseIds: candidates.map((lease) => lease.id),
    };
  }

  /**
   * 到期未续：关闭自动续租且已过结束日的生效租约 → EXPIRED
   * （仍占用房间、继续出账，等待退租结算释放）。
   */
  async expireLeases(
    today: Date = new Date(),
  ): Promise<{ expiredCount: number }> {
    const result = await this.leasesRepository.update(
      {
        status: LeaseStatus.ACTIVE,
        autoRenew: false,
        endDate: LessThan(startOfLeaseDay(today).toDate()),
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
