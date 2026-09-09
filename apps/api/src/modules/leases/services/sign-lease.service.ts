import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { BillingEngineService } from '../../bills/services/billing-engine.service';
import { CreateLeaseDto } from '../dto/create-lease.dto';
import { DepositType } from '../entities/deposit.entity';
import { Lease, LeaseStatus } from '../entities/lease.entity';
import { LeaseWithExpiredFlag } from './lease-lifecycle.service';
import { LeasesService } from './leases.service';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';

@Injectable()
export class SignLeaseService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly leasesService: LeasesService,
    private readonly billingEngine: BillingEngineService,
    private readonly outbox: OutboxPublisher,
  ) {}

  /**
   * 签约编排（lease.sign），同一事务内：签约前置校验 → 创建 DRAFT 租约与费用 →
   * 房间置 OCCUPIED。租约创建即为签约（B-2：无独立草稿停留期）。
   */
  async execute(dto: CreateLeaseDto): Promise<LeaseWithExpiredFlag<Lease>> {
    const { room } = await this.leasesService.assertSignable(dto);

    const leaseId = await this.dataSource.transaction(async (manager) => {
      const { lease, fees } = await this.leasesService.createLeaseRecord(
        manager,
        dto,
      );
      if (lease.status !== LeaseStatus.ACTIVE) {
        return lease.id;
      }

      await this.billingEngine.createDepositBill(
        lease,
        DepositType.ROOM,
        lease.depositAmount,
        manager,
      );
      await this.billingEngine.createDepositBill(
        lease,
        DepositType.KEY,
        lease.keyDepositAmount,
        manager,
      );
      await this.billingEngine.saveInitialReadings(
        lease,
        dto.initialWaterReading,
        dto.initialPowerReading,
        manager,
      );
      await this.leasesService.occupyRoom(manager, room.id);
      await this.billingEngine.generateLeaseBills(
        { ...lease, fees },
        { onlyCurrentPeriod: true },
        manager,
      );
      await this.outbox.record(
        {
          eventType: DomainEventType.LeaseSigned,
          aggregateType: AggregateType.Lease,
          aggregateId: lease.id,
          payload: { leaseId: lease.id },
        },
        manager,
      );
      return lease.id;
    });

    return this.leasesService.getById(leaseId);
  }
}
