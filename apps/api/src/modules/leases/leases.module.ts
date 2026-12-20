import { MoveInController } from './controllers/move-in.controller';
import { MoveInService } from './services/move-in.service';
import { RenewLeaseService } from './services/renew-lease.service';
import { LeaseContractsController } from './controllers/lease-contracts.controller';
import { FeeTypesController } from './controllers/fee-types.controller';
import { LeaseTransferPlansService } from './services/lease-transfer-plans.service';
import { FeeTypesService } from './services/fee-types.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RentalPropertiesModule } from '../rental-properties/rental-properties.module';
import { Room } from '../apartments/entities/room.entity';
import { LeasesService } from './services/leases.service';
import { FeeType } from './entities/fee-type.entity';
import { LeaseFee } from './entities/lease-fee.entity';
import { Lease } from './entities/lease.entity';
import { LeaseAmendment } from './entities/lease-amendment.entity';
import { LeaseContract } from './entities/lease-contract.entity';
import { LeaseContractsService } from './services/lease-contracts.service';
import { LeaseDataModule } from './lease-data.module';
import { LeaseLifecycleModule } from './lease-lifecycle.module';

@Module({
  imports: [
    LeaseDataModule,
    LeaseLifecycleModule,
    RentalPropertiesModule,
    TypeOrmModule.forFeature([
      Lease,
      LeaseAmendment,
      LeaseFee,
      FeeType,
      LeaseContract,
      Room,
    ]),
  ],
  controllers: [MoveInController, LeaseContractsController, FeeTypesController],
  exports: [
    RenewLeaseService,
    FeeTypesService,
    LeaseContractsService,
    LeasesService,
    LeaseTransferPlansService,
  ],
  providers: [
    MoveInService,
    RenewLeaseService,
    LeaseTransferPlansService,
    FeeTypesService,
    LeasesService,
    LeaseContractsService,
  ],
})
export class LeasesModule {}
