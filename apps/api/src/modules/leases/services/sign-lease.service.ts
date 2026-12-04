import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { RoomLifecycleService } from '../../apartments';
import { BillingEngineService } from '../../bills';
import { BookingsService } from '../../bookings';
import { CreateLeaseDto } from '../dto/create-lease.dto';
import { Lease } from '../entities/lease.entity';
import { LeaseWithExpiredFlag } from './lease-lifecycle.service';
import { LeasesService } from './leases.service';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import {
  EFFECTIVE_MASTER_LEASE_STATUSES,
  MasterLease,
} from '../../master-leases/entities/master-lease.entity';

@Injectable()
export class SignLeaseService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly leasesService: LeasesService,
    private readonly roomLifecycle: RoomLifecycleService,
    private readonly billingEngine: BillingEngineService,
    private readonly outbox: OutboxPublisher,
    private readonly bookings: BookingsService,
  ) {}

  /** 签约即生效，锁定房间并生成账单，收款状态独立维护。 */
  async execute(dto: CreateLeaseDto): Promise<LeaseWithExpiredFlag<Lease>> {
    if (dto.initialWaterReading == null || dto.initialPowerReading == null)
      throw new BadRequestException('请填写入住当天的水表、电表底数');
    const { room, masterLease } = await this.leasesService.assertSignable(dto);
    const leaseId = await this.dataSource.transaction(async (manager) => {
      // 与拿房终止/续租共用父合同锁，禁止基于失效上游合同建立新占用。
      const currentMasterLease = await manager
        .getRepository(MasterLease)
        .findOne({
          where: { id: masterLease.id },
          lock: { mode: 'pessimistic_write' },
        });
      if (
        !currentMasterLease ||
        !EFFECTIVE_MASTER_LEASE_STATUSES.includes(currentMasterLease.status) ||
        currentMasterLease.isTerminating
      ) {
        throw new BadRequestException('上游拿房合同状态已变化，请刷新后重试');
      }
      const lease = await this.leasesService.createLeaseRecord(
        manager,
        dto,
        masterLease,
      );
      const booking = dto.bookingId
        ? await this.bookings.closeForSigning(manager, dto.bookingId, room)
        : null;
      await this.roomLifecycle.occupyRoomForLease(
        manager,
        room.id,
        lease.startDate,
        lease.endDate ?? undefined,
      );
      await this.billingEngine.saveInitialReadings(
        lease,
        dto.initialWaterReading,
        dto.initialPowerReading,
        manager,
      );
      await this.billingEngine.billUpTo(lease.id, { manager });
      if (booking) await this.bookings.applyDeposit(manager, booking, lease.id);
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
