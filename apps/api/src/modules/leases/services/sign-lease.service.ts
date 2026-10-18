import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { RoomLifecycleService } from '../../apartments';
import { BillingEngineService } from '../../bills';
import { CreateLeaseDto } from '../dto/create-lease.dto';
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
    private readonly roomLifecycle: RoomLifecycleService,
    private readonly billingEngine: BillingEngineService,
    private readonly outbox: OutboxPublisher,
  ) {}

  /**
   * 签约编排（lease.sign），同一事务内：签约前置校验 → 占用房间 → 创建租约与费用 →
   * 初始读数与首期账单。先占房再建租约：并发签约时只有一个事务能占用成功，
   * 失败方不会留下租约、读数或账单（整体回滚）。
   * 统一账单口径：首期周期账单由 billUpTo 生成，押金条目随首期账单一并出账。
   */
  async execute(dto: CreateLeaseDto): Promise<LeaseWithExpiredFlag<Lease>> {
    const { room } = await this.leasesService.assertSignable(dto);
    const isActive = (dto.status ?? LeaseStatus.DRAFT) === LeaseStatus.ACTIVE;

    const leaseId = await this.dataSource.transaction(async (manager) => {
      if (isActive) {
        await this.roomLifecycle.occupyVacantRoom(manager, room.id);
      }
      const { lease } = await this.leasesService.createLeaseRecord(
        manager,
        dto,
      );
      if (lease.status !== LeaseStatus.ACTIVE) {
        return lease.id;
      }

      await this.billingEngine.saveInitialReadings(
        lease,
        dto.initialWaterReading,
        dto.initialPowerReading,
        manager,
      );
      await this.billingEngine.billUpTo(lease.id, { manager });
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
