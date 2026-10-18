import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { RoomLifecycleService } from '../../apartments';
import { BillingEngineService } from '../../bills';
import { Lease } from '../entities/lease.entity';
import { LeaseWithExpiredFlag } from './lease-lifecycle.service';
import { LeasesService } from './leases.service';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';

@Injectable()
export class ActivateLeaseService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly leasesService: LeasesService,
    private readonly roomLifecycle: RoomLifecycleService,
    private readonly billingEngine: BillingEngineService,
    private readonly outbox: OutboxPublisher,
  ) {}

  /**
   * 激活编排（lease.activate），同一事务内：激活前置校验 → 占用房间 → 租约置 ACTIVE。
   * 先占房再激活：并发占用失败时租约仍为草稿，不会留下读数或首期账单。
   * 统一账单口径：首期周期账单由 billUpTo 生成，押金条目随首期账单一并出账。
   */
  async execute(id: string): Promise<LeaseWithExpiredFlag<Lease>> {
    const { lease } = await this.leasesService.assertActivatable(id);

    await this.dataSource.transaction(async (manager) => {
      await this.roomLifecycle.occupyVacantRoom(manager, lease.roomId);
      const activeLease = await this.leasesService.activateLeaseRecord(
        manager,
        lease,
      );
      const readingCount = await this.billingEngine.countLeaseReadings(
        id,
        manager,
      );
      if (readingCount === 0) {
        await this.billingEngine.saveInitialReadings(
          activeLease,
          0,
          0,
          manager,
        );
      }
      await this.billingEngine.billUpTo(lease.id, { manager });
      await this.outbox.record(
        {
          eventType: DomainEventType.LeaseActivated,
          aggregateType: AggregateType.Lease,
          aggregateId: activeLease.id,
          payload: { leaseId: activeLease.id },
        },
        manager,
      );
    });

    return this.leasesService.getById(id);
  }
}
