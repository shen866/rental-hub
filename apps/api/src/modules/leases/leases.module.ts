import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApartmentsModule } from '../apartments/apartments.module';
import { Room } from '../apartments/entities/room.entity';
import { BillsModule } from '../bills/bills.module';
import { Tenant } from '../tenants/entities/tenant.entity';
import { LeasesService } from './services/leases.service';
import { SignLeaseService } from './services/sign-lease.service';
import { RenewLeaseService } from './services/renew-lease.service';
import { ReservationTimeoutService } from './services/reservation-timeout.service';
import { FeeType } from './entities/fee-type.entity';
import { LeaseFee } from './entities/lease-fee.entity';
import { Lease } from './entities/lease.entity';
import { LeaseAmendment } from './entities/lease-amendment.entity';
import { LeaseContract } from './entities/lease-contract.entity';
import { LeaseContractsService } from './services/lease-contracts.service';
import { LeaseDataModule } from './lease-data.module';
import { LeaseDepositModule } from './lease-deposit.module';
import { LeaseLifecycleModule } from './lease-lifecycle.module';
import { LeaseLifecycleJob } from './services/lease-lifecycle.job';
import { LeasesController } from './controllers/leases.controller';
import { LeaseContractsController } from './controllers/lease-contracts.controller';
import { DepositsController } from './controllers/deposits.controller';
import { CheckoutsModule } from '../checkouts/checkouts.module';
import { TransferLeaseService } from './services/transfer-lease.service';
import { LeaseTransferController } from './controllers/lease-transfer.controller';

@Module({
  imports: [
    BillsModule,
    LeaseDataModule,
    LeaseDepositModule,
    LeaseLifecycleModule,
    ApartmentsModule,
    CheckoutsModule,
    TypeOrmModule.forFeature([
      Lease,
      LeaseAmendment,
      LeaseFee,
      FeeType,
      LeaseContract,
      Room,
      Tenant,
    ]),
  ],
  controllers: [
    LeasesController,
    LeaseContractsController,
    DepositsController,
    LeaseTransferController,
  ],
  providers: [
    LeasesService,
    SignLeaseService,
    RenewLeaseService,
    TransferLeaseService,
    ReservationTimeoutService,
    LeaseContractsService,
    LeaseLifecycleJob,
  ],
})
export class LeasesModule {}
