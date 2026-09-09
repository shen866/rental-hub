import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { BillingEngineService } from '../../bills/services/billing-engine.service';
import { DepositType } from '../entities/deposit.entity';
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
    private readonly billingEngine: BillingEngineService,
    private readonly outbox: OutboxPublisher,
  ) {}

  /** 激活编排（lease.activate），同一事务内：激活前置校验 → 租约置 ACTIVE。 */
  async execute(id: string): Promise<LeaseWithExpiredFlag<Lease>> {
    const { lease } = await this.leasesService.assertActivatable(id);

    await this.dataSource.transaction(async (manager) => {
      const activeLease = await this.leasesService.activateLeaseRecord(
        manager,
        lease,
      );
      await this.billingEngine.createDepositBill(
        activeLease,
        DepositType.ROOM,
        lease.depositAmount,
        manager,
      );
      await this.billingEngine.createDepositBill(
        activeLease,
        DepositType.KEY,
        lease.keyDepositAmount,
        manager,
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
      await this.leasesService.occupyRoom(manager, lease.roomId);
      await this.billingEngine.generateLeaseBills(
        activeLease,
        { onlyCurrentPeriod: true },
        manager,
      );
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
