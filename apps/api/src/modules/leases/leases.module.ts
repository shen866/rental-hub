import { LeaseCorrectionsService } from './services/lease-corrections.service';
import { FeeTypesController } from './controllers/fee-types.controller';
import { FeeTypesService } from './services/fee-types.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApartmentsModule } from '../apartments/apartments.module';
import { Room } from '../apartments/entities/room.entity';
import { BookingsModule } from '../bookings/bookings.module';
import { LeaseChargeDataModule } from '../bills/lease-charge-data.module';
import { BillsModule } from '../bills/bills.module';
import { Tenant } from '../tenants/entities/tenant.entity';
import { LeasesService } from './services/leases.service';
import { SignLeaseService } from './services/sign-lease.service';
import { RenewLeaseService } from './services/renew-lease.service';
import { FeeType } from './entities/fee-type.entity';
import { LeaseFee } from './entities/lease-fee.entity';
import { Lease } from './entities/lease.entity';
import { LeaseAmendment } from './entities/lease-amendment.entity';
import { LeaseContract } from './entities/lease-contract.entity';
import { LeaseContractsService } from './services/lease-contracts.service';
import { LeaseDataModule } from './lease-data.module';
import { LeaseDepositModule } from './lease-deposit.module';
import { LeaseLifecycleModule } from './lease-lifecycle.module';
import { LeasesController } from './controllers/leases.controller';
import { LeaseContractsController } from './controllers/lease-contracts.controller';
import { DepositsController } from './controllers/deposits.controller';
import { CheckoutsModule } from '../checkouts/checkouts.module';
import { TransferLeaseService } from './services/transfer-lease.service';
import { LeaseTransferController } from './controllers/lease-transfer.controller';

@Module({
  imports: [
    BillsModule,
    LeaseChargeDataModule,
    BookingsModule,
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
    FeeTypesController,
    LeasesController,
    LeaseContractsController,
    DepositsController,
    LeaseTransferController,
  ],
  providers: [
    LeaseCorrectionsService,
    FeeTypesService,
    LeasesService,
    SignLeaseService,
    RenewLeaseService,
    TransferLeaseService,
    LeaseContractsService,
  ],
})
export class LeasesModule {}
