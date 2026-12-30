import { addMoney, roundMoney } from '../../../common/utils/money.util';
import { LeaseAccountQueryService } from './lease-account-query.service';
import { MetersService } from '../../apartments';
import { Booking } from '../../bookings/entities/booking.entity';
import {
  startOfDay,
  businessToday,
  dateKeyOf,
} from '../../../common/utils/date.util';
import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { RoomLifecycleService } from '../../rental-properties';
import { BillingEngineService, PaymentsService } from '../../bills';
import { BookingsService } from '../../bookings';
import {
  CreateLeaseDto,
  LeaseWithExpiredFlag,
  LeasesService,
} from '../../leases';
import { Lease, RentCycle } from '../../leases/entities/lease.entity';
import { LeaseContinuationService } from './lease-continuation.service';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { lockRentableMasterLease } from '../../master-leases';

@Injectable()
export class SignLeaseService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly leasesService: LeasesService,
    private readonly roomLifecycle: RoomLifecycleService,
    private readonly meters: MetersService,
    private readonly billingEngine: BillingEngineService,
    private readonly outbox: OutboxPublisher,
    private readonly bookings: BookingsService,
    private readonly payments: PaymentsService,
    private readonly accountQuery: LeaseAccountQueryService,
    private readonly continuation: LeaseContinuationService,
  ) {}

  /** 预览不创建租客、账单或占用，正式签约仍在事务中核验。 */
  async preview(dto: CreateLeaseDto) {
    const { room } = await this.leasesService.assertSignable(dto);
    const lease = Object.assign(new Lease(), {
      rentAmount: dto.rentAmount,
      rentCycle: dto.rentCycle,
      startDate: startOfDay(dto.startDate).toDate(),
      endDate: startOfDay(dto.endDate).toDate(),
    });
    const initial = this.billingEngine.previewInitialRent(lease);
    const feeAmount = addMoney(...(dto.fees ?? []).map((fee) => fee.amount));
    const roomDepositAmount = roundMoney(
      this.leasesService.signingDeposit(dto),
    );
    const bookingCredit = dto.bookingId
      ? await this.bookings.signingCredit(dto.bookingId, room)
      : 0;
    return {
      ...initial,
      feeAmount,
      roomDepositAmount,
      bookingCredit,
      netAmount: addMoney(
        initial.rent,
        feeAmount,
        roomDepositAmount,
        -bookingCredit,
      ),
    };
  }
  /** 签约即生效，锁定房间并生成账单，收款状态独立维护。 */
  async execute(dto: CreateLeaseDto): Promise<LeaseWithExpiredFlag<Lease>> {
    if (dto.initialWaterReading == null || dto.initialPowerReading == null)
      throw new BadRequestException('请填写入住当天的水表、电表底数');
    if (dto.rentCycle !== RentCycle.MONTHLY && dto.expectedInitialRent == null)
      throw new BadRequestException('季付和年付请先核对首期房租');
    const { room, masterLease } = await this.leasesService.assertSignable(dto);
    const leaseId = await this.dataSource.transaction(async (manager) => {
      const currentMasterLease = await lockRentableMasterLease(
        manager,
        masterLease.id,
      );
      const lease = await this.leasesService.createLeaseRecord(
        manager,
        dto,
        currentMasterLease,
      );
      if (
        dto.expectedInitialRent != null &&
        this.billingEngine.previewInitialRent(lease).rent !==
          dto.expectedInitialRent
      )
        throw new BadRequestException('首期房租已变化，请重新核对');
      if (dto.visitId) {
        const phone = dto.tenant?.phone ?? dto.visitPhone;
        if (!phone) throw new BadRequestException('缺少来源带看手机号');
        await this.bookings.finishVisit(
          manager,
          dto.visitId,
          dto.roomId,
          phone,
        );
      }
      const booking = dto.bookingId
        ? await this.bookings.closeForSigning(manager, dto.bookingId, room)
        : null;
      await this.roomLifecycle.occupyRoomForLease(
        manager,
        room.id,
        lease.startDate,
        lease.endDate ?? undefined,
      );
      await this.meters.saveInitialReadings(
        lease,
        dto.initialWaterReading,
        dto.initialPowerReading,
        manager,
      );
      await this.billingEngine.billUpTo(lease.id, { manager });
      if (booking) await this.applyDeposit(manager, booking, lease.id);
      await this.outbox.record(
        {
          eventType: DomainEventType.LeaseSigned,
          aggregateType: AggregateType.Lease,
          aggregateId: lease.id,
          payload: { leaseId: lease.id },
        },
        manager,
      );
      if (
        lease.autoRenew &&
        lease.endDate &&
        dateKeyOf(lease.endDate) < businessToday()
      )
        await this.continuation.continueExpiredLease(manager, lease.id);
      return lease.id;
    });
    return this.accountQuery.getById(leaseId);
  }
  /** 出账后将原定金按实收日期和方式核销，关联流水与签约一起提交。 */
  private async applyDeposit(
    manager: EntityManager,
    booking: Booking,
    leaseId: string,
  ) {
    if (
      !booking.depositAmount ||
      !booking.depositMethod ||
      !booking.recordedById ||
      !booking.depositPaidAt
    )
      return;
    const [payment] = await this.payments.recordLeasePayment(
      leaseId,
      booking.recordedById,
      {
        amount: booking.depositAmount,
        method: booking.depositMethod,
        paidAt: booking.depositPaidAt,
        note: '预订定金转入',
      },
      manager,
    );
    await this.bookings.linkPayment(manager, booking.id, payment.id);
  }
}
