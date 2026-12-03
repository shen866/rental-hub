import { ApartmentsModule } from '../modules/apartments/apartments.module';
import { Module } from '@nestjs/common';
import { BillsModule } from '../modules/bills/bills.module';
import { ExpensesModule } from '../modules/expenses/expenses.module';
import { LeaseLifecycleModule } from '../modules/leases/lease-lifecycle.module';
import { MasterLeaseLifecycleModule } from '../modules/master-leases/master-lease-lifecycle.module';
import { DailyBillingJob } from './daily-billing.job';

@Module({
  imports: [
    ApartmentsModule,
    LeaseLifecycleModule,
    MasterLeaseLifecycleModule,
    BillsModule,
    ExpensesModule,
  ],
  providers: [DailyBillingJob],
})
export class DailyBillingModule {}
