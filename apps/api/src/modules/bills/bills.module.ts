import { ContractDepositBillsService } from './services/contract-deposit-bills.service';
import { AuditModule } from '../audit/audit.module';
import { LeaseChargeAgreementsService } from './services/lease-charge-agreements.service';
import { ContractChargeCorrectionsService } from './services/contract-charge-corrections.service';
import { BillStatementItem } from './entities/bill-statement-item.entity';
import { BillStatement } from './entities/bill-statement.entity';
import { BillDifferencesService } from './services/bill-differences.service';
import { LeaseChargesController } from './controllers/lease-charges.controller';
import { LeaseChargesService } from './services/lease-charges.service';
import { ExtraBillsService } from './services/extra-bills.service';
import { BillRefund } from './entities/bill-refund.entity';
import { BillAudit } from './entities/bill-audit.entity';
import { BillingAttempt } from '../../shared/database/billing-attempt.entity';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RentalPropertiesModule } from '../rental-properties/rental-properties.module';
import { Room } from '../apartments/entities/room.entity';
import { LeaseDataModule } from '../leases/lease-data.module';
import { LeaseDepositModule } from '../deposit-accounts/lease-deposit.module';
import { LeaseBillingCursorModule } from '../leases/lease-billing-cursor.module';
import { LeaseLifecycleModule } from '../leases/lease-lifecycle.module';
import { BillsService } from './services/bills.service';
import { MeterReadingsService } from './services/meter-readings.service';
import { PaymentsService } from './services/payments.service';
import { SettlementBillService } from './services/settlement-bill.service';
import { Bill } from './entities/bill.entity';
import { MeterReading } from '../apartments/entities/meter-reading.entity';
import { Payment } from './entities/payment.entity';
import { PaymentAllocation } from './entities/payment-allocation.entity';
import { PaymentRefund } from './entities/payment-refund.entity';
import { BillingEngineService } from './services/billing-engine.service';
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
    RentalPropertiesModule,
    AuditModule,
    LeaseDataModule,
    LeaseDepositModule,
    LeaseBillingCursorModule,
    LeaseLifecycleModule,
    TypeOrmModule.forFeature([
      BillingAttempt,
      BillRefund,
      BillAudit,
      BillStatement,
      BillStatementItem,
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
    LeaseChargeAgreementsService,
    ContractChargeCorrectionsService,
    ContractDepositBillsService,
    LeaseChargesService,
    ExtraBillsService,
    BillDifferencesService,
    BillingEngineService,
    PaymentsService,
    BillsService,
    MeterReadingsService,
    SettlementBillService,
  ],
  exports: [
    LeaseChargeAgreementsService,
    ContractChargeCorrectionsService,
    LeaseChargesService,
    BillingEngineService,
    MeterReadingsService,
    SettlementBillService,
    PaymentsService,
    BillsService,
  ],
})
export class BillsModule {}
