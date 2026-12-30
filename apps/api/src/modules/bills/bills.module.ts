import { LeaseCharge } from './entities/lease-charge.entity';
import { RoomDepositsService } from './services/room-deposits.service';
import { AuditModule } from '../audit/audit.module';
import { LeaseChargeAgreementsService } from './services/lease-charge-agreements.service';
import { ContractDepositBillsService } from './services/contract-deposit-bills.service';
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
import { LeaseDataModule } from '../leases/lease-data.module';
import { LeaseDepositModule } from '../deposit-accounts/lease-deposit.module';
import { LeaseBillingCursorModule } from '../leases/lease-billing-cursor.module';
import { LeaseLifecycleModule } from '../leases/lease-lifecycle.module';
import { BillsService } from './services/bills.service';
import { SetupModule } from '../setup/setup.module';
import { MeterReadingsService } from './services/meter-readings.service';
import { PaymentsService } from './services/payments.service';
import { SettlementBillService } from './services/settlement-bill.service';
import { Bill } from './entities/bill.entity';
import { Payment } from './entities/payment.entity';
import { PaymentAllocation } from './entities/payment-allocation.entity';
import { PaymentRefund } from './entities/payment-refund.entity';
import { BillingEngineService } from './services/billing-engine.service';
import { BillsController } from './controllers/bills.controller';
import { LeasePaymentsController } from './controllers/lease-payments.controller';
import { MeterReadingsController } from './controllers/meter-readings.controller';
import { PaymentsController } from './controllers/payments.controller';

@Module({
  imports: [
    SetupModule,
    RentalPropertiesModule,
    AuditModule,
    LeaseDataModule,
    LeaseDepositModule,
    LeaseBillingCursorModule,
    LeaseLifecycleModule,
    TypeOrmModule.forFeature([
      LeaseCharge,
      BillingAttempt,
      BillRefund,
      BillAudit,
      BillStatement,
      BillStatementItem,
      Bill,
      Payment,
      PaymentAllocation,
      PaymentRefund,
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
    ContractDepositBillsService,
    RoomDepositsService,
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
    ContractDepositBillsService,
    LeaseChargesService,
    BillingEngineService,
    MeterReadingsService,
    SettlementBillService,
    PaymentsService,
    BillsService,
  ],
})
export class BillsModule {}
