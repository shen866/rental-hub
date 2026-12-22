import { LeaseLifecycleModule } from '../leases/lease-lifecycle.module';
import { AuditModule } from '../audit/audit.module';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LeaseCharge } from '../bills/entities/lease-charge.entity';
import { Deposit } from '../deposit-accounts/entities/deposit.entity';
import { LeaseAccountQueryService } from './tenant/lease-account-query.service';
import { LeasesModule } from '../leases/leases.module';

import { VoidLeaseService } from './void-lease.service';
import { LeaseContinuationModule } from './lease-continuation.module';
import { LeaseChangesService } from './tenant/lease-changes.service';
import { Module } from '@nestjs/common';
import { RentalPropertiesModule } from '../rental-properties/rental-properties.module';
import { BookingsModule } from '../bookings/bookings.module';
import { BillsModule } from '../bills/bills.module';
import { SignLeaseService } from './tenant/sign-lease.service';
import { SignTransferLeaseService } from './tenant/sign-transfer-lease.service';
import { LeaseDepositModule } from '../deposit-accounts/lease-deposit.module';
import { LeasesController } from './tenant/leases.controller';

import { CheckoutsModule } from '../checkouts/checkouts.module';
import { TransferLeaseService } from './tenant/transfer-lease.service';
import { LeaseTransferController } from './tenant/lease-transfer.controller';

@Module({
  imports: [
    AuditModule,
    TypeOrmModule.forFeature([LeaseCharge, Deposit]),
    LeasesModule,
    LeaseLifecycleModule,
    BillsModule,
    BookingsModule,
    LeaseDepositModule,
    LeaseContinuationModule,
    RentalPropertiesModule,
    CheckoutsModule,
  ],
  controllers: [LeasesController, LeaseTransferController],
  providers: [
    LeaseAccountQueryService,
    VoidLeaseService,
    LeaseChangesService,
    SignLeaseService,
    SignTransferLeaseService,
    TransferLeaseService,
  ],
})
export class TenantAccountingModule {}
