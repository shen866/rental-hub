import { BillDifferencesService } from './services/bill-differences.service';
import { LeaseChargesController } from './controllers/lease-charges.controller';
import { LeaseChargesService } from './services/lease-charges.service';
import { ExtraBillsService } from './services/extra-bills.service';
import { LeaseCharge } from './entities/lease-charge.entity';
import { BillRefund } from './entities/bill-refund.entity';
import { BillAdjustmentsService } from './services/bill-adjustments.service';
import { BillAudit } from './entities/bill-audit.entity';
import { BillingAttempt } from '../../shared/database/billing-attempt.entity';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApartmentsModule } from '../apartments/apartments.module';
import { Room } from '../apartments/entities/room.entity';
import { LeaseDataModule } from '../leases/lease-data.module';
import { LeaseDepositModule } from '../leases/lease-deposit.module';
import { LeaseBillingCursorModule } from '../leases/lease-billing-cursor.module';
import { LeaseLifecycleModule } from '../leases/lease-lifecycle.module';
import { BillsService } from './services/bills.service';
import { BillingDueJob } from './services/billing-due.job';
import { MeterReadingsService } from './services/meter-readings.service';
import { PaymentsService } from './services/payments.service';
import { SettlementBillService } from './services/settlement-bill.service';
import { Bill } from './entities/bill.entity';
import { MeterReading } from './entities/meter-reading.entity';
import { Payment } from './entities/payment.entity';
import { PaymentAllocation } from './entities/payment-allocation.entity';
import { PaymentRefund } from './entities/payment-refund.entity';
import { BillingEngineService } from './services/billing-engine.service';
import { BillingEventListener } from './services/billing-listener.service';
import { BillsController } from './controllers/bills.controller';
import { LeasePaymentsController } from './controllers/lease-payments.controller';
import { MeterReadingsController } from './controllers/meter-readings.controller';
import { PaymentsController } from './controllers/payments.controller';

/**
 * 账单模块：账单生成引擎、收款、抄表与每日出账触发。
 * 读取租约走 LeaseDataModule，押金写入走 LeaseDepositModule，
 * 不再直接操作 Lease / Deposit 仓库。
 */
@Module({
  imports: [
    ApartmentsModule,
    LeaseDataModule,
    LeaseDepositModule,
    LeaseBillingCursorModule,
    LeaseLifecycleModule,
    TypeOrmModule.forFeature([
      LeaseCharge,
      BillingAttempt,
      BillRefund,
      BillAudit,
      Bill,
      Payment,
      PaymentAllocation,
      PaymentRefund,
      MeterReading,
      Room,
    ]),
  ],
  controllers: [
    LeaseChargesController,
    BillsController,
    MeterReadingsController,
    LeasePaymentsController,
    PaymentsController,
  ],
  providers: [
    LeaseChargesService,
    ExtraBillsService,
    BillAdjustmentsService,
    BillDifferencesService,
    BillingEngineService,
    PaymentsService,
    BillsService,
    MeterReadingsService,
    SettlementBillService,
    BillingDueJob,
    BillingEventListener,
  ],
  exports: [
    LeaseChargesService,
    BillingEngineService,
    MeterReadingsService,
    SettlementBillService,
    PaymentsService,
    BillsService,
  ],
})
export class BillsModule {}
