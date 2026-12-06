import { LeaseContinuationModule } from '../modules/accounting/lease-continuation.module';
import { Module } from '@nestjs/common';
import { BillsModule } from '../modules/bills/bills.module';
import { ExpensesModule } from '../modules/expenses/expenses.module';
import { LeaseLifecycleModule } from '../modules/leases/lease-lifecycle.module';
import { MasterLeaseLifecycleModule } from '../modules/master-leases/master-lease-lifecycle.module';
import { DailyBillingJob } from './daily-billing.job';

@Module({
  imports: [
    LeaseLifecycleModule,
    LeaseContinuationModule,
    MasterLeaseLifecycleModule,
    BillsModule,
    ExpensesModule,
  ],
  providers: [DailyBillingJob],
})
export class DailyBillingModule {}
