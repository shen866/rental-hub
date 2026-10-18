import { RentSettlementService } from './services/rent-settlement.service';
import { CheckoutQueryService } from './services/checkout-query.service';
import { CheckoutVoidService } from './services/checkout-void.service';
import { DepositSettlementService } from './services/deposit-settlement.service';
import { LandlordCheckoutService } from './services/landlord-checkout.service';
import { LeaseCheckoutService } from './services/lease-checkout.service';
import { Module } from '@nestjs/common';
import { ApartmentsModule } from '../apartments/apartments.module';
import { BillsModule } from '../bills/bills.module';
import { LeaseDataModule } from '../leases/lease-data.module';
import { MasterLeaseDataModule } from '../master-leases/master-lease-data.module';
import { CheckoutsController } from './checkouts.controller';
import { LeaseTerminationController } from './controllers/lease-termination.controller';
import { CheckoutService } from './checkout.service';

/**
 * 退房结算模块（B-7）：验收单查询 + 租客侧退租结算编排（自 leases 抽取复用）+
 * 结算作废/重算（B-8）。退租端点（lease.terminate）由 LeaseTerminationController
 * 挂在 staff/leases 路径下以保持 API 契约不变，编排在 LeaseCheckoutService，
 * CheckoutService 只作为控制器统一入口。
 */
@Module({
  imports: [
    BillsModule,
    LeaseDataModule,
    MasterLeaseDataModule,
    ApartmentsModule,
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
  exports: [CheckoutService, LandlordCheckoutService],
})
export class CheckoutsModule {}
