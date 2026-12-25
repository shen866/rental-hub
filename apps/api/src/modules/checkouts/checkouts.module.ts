import { TypeOrmModule } from '@nestjs/typeorm';
import { InspectionDataModule } from '../inspections/inspection-data.module';
import { Settlement } from './entities/settlement.entity';
import { RentSettlementService } from './services/rent-settlement.service';
import { CheckoutQueryService } from './services/checkout-query.service';
import { CheckoutVoidService } from './services/checkout-void.service';
import { DepositSettlementService } from './services/deposit-settlement.service';
import { LandlordCheckoutService } from './services/landlord-checkout.service';
import { LeaseCheckoutService } from './services/lease-checkout.service';
import { Module } from '@nestjs/common';
import { RentalPropertiesModule } from '../rental-properties/rental-properties.module';
import { AuditModule } from '../audit/audit.module';
import { BillsModule } from '../bills/bills.module';
import { LeaseDepositModule } from '../deposit-accounts/lease-deposit.module';
import { LeaseLifecycleModule } from '../leases/lease-lifecycle.module';
import { MasterLeaseLifecycleModule } from '../master-leases/master-lease-lifecycle.module';
import { CheckoutsController } from './checkouts.controller';
import { LeaseTerminationController } from './controllers/lease-termination.controller';
import { CheckoutService } from './checkout.service';

/** 租客退租意向与结算、退房记录查询、房东退房结算作废。 */
@Module({
  imports: [
    InspectionDataModule,
    TypeOrmModule.forFeature([Settlement]),
    BillsModule,
    LeaseDepositModule,
    LeaseLifecycleModule,
    MasterLeaseLifecycleModule,
    RentalPropertiesModule,
    AuditModule,
  ],
  controllers: [CheckoutsController, LeaseTerminationController],
  providers: [
    CheckoutService,
    CheckoutQueryService,
    LeaseCheckoutService,
    CheckoutVoidService,
    DepositSettlementService,
    LandlordCheckoutService,
    RentSettlementService,
  ],
  exports: [LandlordCheckoutService, LeaseCheckoutService],
})
export class CheckoutsModule {}
