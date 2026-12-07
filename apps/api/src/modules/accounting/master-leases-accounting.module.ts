import { MasterLeaseChangesService } from './landlord/master-lease-changes.service';
import { RentalPropertiesModule } from '../rental-properties/rental-properties.module';
import { MasterLeaseLifecycleModule } from '../master-leases/master-lease-lifecycle.module';
import { MasterLeasesModule } from '../master-leases/master-leases.module';
import { ManagementHandoverService } from './landlord/management-handover.service';
import { ManagementHandover } from '../master-leases/entities/management-handover.entity';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ExpensesModule } from '../expenses/expenses.module';
import { MasterLeaseDepositModule } from '../deposit-accounts/master-lease-deposit.module';
import { MasterLeasesController } from './landlord/master-leases.controller';

import { MasterLease } from '../master-leases/entities/master-lease.entity';
import { SignMasterLeaseService } from './landlord/sign-master-lease.service';

@Module({
  imports: [
    RentalPropertiesModule,
    MasterLeasesModule,
    MasterLeaseLifecycleModule,
    MasterLeaseDepositModule,
    ExpensesModule,
    TypeOrmModule.forFeature([MasterLease, ManagementHandover]),
  ],
  controllers: [MasterLeasesController],
  providers: [
    ManagementHandoverService,
    SignMasterLeaseService,
    MasterLeaseChangesService,
  ],
})
export class LandlordAccountingModule {}
