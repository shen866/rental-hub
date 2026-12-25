import { MasterLeaseDataModule } from '../master-leases/master-lease-data.module';
import { MasterLeaseChangesService } from './landlord/master-lease-changes.service';
import { RentalPropertiesModule } from '../rental-properties/rental-properties.module';
import { MasterLeaseLifecycleModule } from '../master-leases/master-lease-lifecycle.module';
import { MasterLeasesModule } from '../master-leases/master-leases.module';
import { Module } from '@nestjs/common';
import { ExpensesModule } from '../expenses/expenses.module';
import { MasterLeaseDepositModule } from '../deposit-accounts/master-lease-deposit.module';
import { MasterLeasesController } from './landlord/master-leases.controller';

import { SignMasterLeaseService } from './landlord/sign-master-lease.service';

@Module({
  imports: [
    RentalPropertiesModule,
    MasterLeasesModule,
    MasterLeaseLifecycleModule,
    MasterLeaseDepositModule,
    ExpensesModule,
    MasterLeaseDataModule,
  ],
  controllers: [MasterLeasesController],
  providers: [SignMasterLeaseService, MasterLeaseChangesService],
})
export class LandlordAccountingModule {}
