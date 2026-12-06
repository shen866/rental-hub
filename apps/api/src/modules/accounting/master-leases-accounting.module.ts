import { TerminationProgress, TerminationTasksService } from '../master-leases';
import { MasterLeasesModule } from '../master-leases/master-leases.module';
import { LeaseLifecycleModule } from '../leases/lease-lifecycle.module';
import { ManagementHandoverService } from './landlord/management-handover.service';
import { ManagementHandover } from '../master-leases/entities/management-handover.entity';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RentalPropertiesModule } from '../rental-properties/rental-properties.module';
import { Checkout } from '../inspections/entities/checkout.entity';
import { Settlement } from '../checkouts/entities/settlement.entity';
import { CheckoutsModule } from '../checkouts/checkouts.module';
import { ExpensesModule } from '../expenses/expenses.module';
import { LandlordsModule } from '../landlords/landlords.module';
import { LeaseDataModule } from '../leases/lease-data.module';
import { MasterLeaseDepositModule } from '../deposit-accounts/master-lease-deposit.module';
import { MasterLeaseLifecycleModule } from '../master-leases/master-lease-lifecycle.module';
import { MasterLeasesController } from './landlord/master-leases.controller';

import { MasterLease } from '../master-leases/entities/master-lease.entity';
import { MasterLeaseTerminationTask } from '../master-leases/entities/master-lease-termination-task.entity';
import { MasterLeaseTerminationTaskStep } from '../master-leases/entities/master-lease-termination-task-step.entity';
import { MasterLeaseTerminationTaskRunner } from './landlord/master-lease-termination-task.runner';
import { MasterLeaseTerminationTaskService } from './landlord/master-lease-termination-task.service';
import { SettleLandlordDepositService } from '../deposit-accounts';
import { SignMasterLeaseService } from './landlord/sign-master-lease.service';
import { TerminateMasterLeaseService } from './landlord/terminate-master-lease.service';

@Module({
  imports: [
    MasterLeasesModule,
    RentalPropertiesModule,
    LandlordsModule,
    LeaseDataModule,
    LeaseLifecycleModule,
    CheckoutsModule,
    MasterLeaseDepositModule,
    MasterLeaseLifecycleModule,
    ExpensesModule,
    TypeOrmModule.forFeature([
      MasterLease,
      ManagementHandover,
      Checkout,
      Settlement,
      MasterLeaseTerminationTask,
      MasterLeaseTerminationTaskStep,
    ]),
  ],
  controllers: [MasterLeasesController],
  providers: [
    TerminationProgress,
    TerminationTasksService,
    ManagementHandoverService,
    SignMasterLeaseService,
    TerminateMasterLeaseService,
    MasterLeaseTerminationTaskService,
    MasterLeaseTerminationTaskRunner,
    SettleLandlordDepositService,
  ],
})
export class LandlordAccountingModule {}
