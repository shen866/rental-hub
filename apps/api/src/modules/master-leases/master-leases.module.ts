import { LeaseLifecycleModule } from '../leases/lease-lifecycle.module';
import { ManagementHandoverService } from './services/management-handover.service';
import { ManagementHandover } from './entities/management-handover.entity';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApartmentsModule } from '../apartments/apartments.module';
import { Checkout } from '../checkouts/entities/checkout.entity';
import { Settlement } from '../checkouts/entities/settlement.entity';
import { CheckoutsModule } from '../checkouts/checkouts.module';
import { ExpensesModule } from '../expenses/expenses.module';
import { LandlordsModule } from '../landlords/landlords.module';
import { LeaseDataModule } from '../leases/lease-data.module';
import { MasterLeaseDepositModule } from './master-lease-deposit.module';
import { MasterLeaseLifecycleModule } from './master-lease-lifecycle.module';
import { MasterLeasesController } from './master-leases.controller';
import { LandlordDepositsController } from './controllers/landlord-deposits.controller';
import { MasterLease } from './entities/master-lease.entity';
import { MasterLeaseTerminationTask } from './entities/master-lease-termination-task.entity';
import { MasterLeaseTerminationTaskStep } from './entities/master-lease-termination-task-step.entity';
import { ExpireMasterLeasesService } from './services/expire-master-leases.service';
import { MasterLeaseExpiryJob } from './services/master-lease-expiry.job';
import { MasterLeaseTerminationTaskRunner } from './services/master-lease-termination-task.runner';
import { MasterLeaseTerminationTaskService } from './services/master-lease-termination-task.service';
import { MasterLeasesService } from './services/master-leases.service';
import { SettleLandlordDepositService } from './services/settle-landlord-deposit.service';
import { SignMasterLeaseService } from './services/sign-master-lease.service';
import { TerminateMasterLeaseService } from './services/terminate-master-lease.service';

/**
 * 拿房模块：拿房合同、付房东押金、签约/激活/续租/退房编排。
 * 单向依赖约定：master-leases → expenses / apartments / landlords / leases(数据访问)，
 * 编排服务负责步骤顺序与事务边界，领域服务只提供各自域内操作。
 */
@Module({
  imports: [
    ApartmentsModule,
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
  controllers: [MasterLeasesController, LandlordDepositsController],
  providers: [
    MasterLeasesService,
    ManagementHandoverService,
    SignMasterLeaseService,
    TerminateMasterLeaseService,
    MasterLeaseTerminationTaskService,
    MasterLeaseTerminationTaskRunner,
    SettleLandlordDepositService,
    ExpireMasterLeasesService,
    MasterLeaseExpiryJob,
  ],
})
export class MasterLeasesModule {}
