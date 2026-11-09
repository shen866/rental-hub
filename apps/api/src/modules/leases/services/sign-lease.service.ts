import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { RoomLifecycleService } from '../../apartments';
import { BillingEngineService } from '../../bills';
import { CreateLeaseDto } from '../dto/create-lease.dto';
import { Lease } from '../entities/lease.entity';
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

  /** 签约只创建待首款租约、预定单元并生成首期账单，不直接生效。 */
  async execute(dto: CreateLeaseDto): Promise<LeaseWithExpiredFlag<Lease>> {
    if (
      dto.initialWaterReading === undefined ||
      dto.initialPowerReading === undefined
    )
      throw new BadRequestException('请填写入住当天的水表、电表底数');
    const { room, masterLease } = await this.leasesService.assertSignable(dto);
    const leaseId = await this.dataSource.transaction(async (manager) => {
      const lease = await this.leasesService.createLeaseRecord(
        manager,
        dto,
        masterLease,
      );
      await this.roomLifecycle.reserveRoom(
        manager,
        room.id,
        lease.reservedUntil!,
      );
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
