import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApartmentsModule } from '../apartments/apartments.module';
import { Meter } from '../apartments/entities/meter.entity';
import { Room } from '../apartments/entities/room.entity';
import { BillsModule } from '../bills/bills.module';
import { MeterReading } from '../bills/entities/meter-reading.entity';
import { CheckoutsModule } from '../checkouts/checkouts.module';
import { Checkout } from '../checkouts/entities/checkout.entity';
import { Settlement } from '../checkouts/entities/settlement.entity';
import { Tenant } from '../tenants/entities/tenant.entity';
import { LeasesService } from './services/leases.service';
import { ActivateLeaseService } from './services/activate-lease.service';
import { SignLeaseService } from './services/sign-lease.service';
import { TerminateLeaseService } from './services/terminate-lease.service';
import { RenewLeaseService } from './services/renew-lease.service';
import { Deposit } from './entities/deposit.entity';
import { DepositTransaction } from './entities/deposit-transaction.entity';
import { LeaseFee } from './entities/lease-fee.entity';
import { Lease } from './entities/lease.entity';
import { LeaseLifecycleService } from './services/lease-lifecycle.service';
import { LeaseDataModule } from './lease-data.module';
import { LeasesController } from './controllers/leases.controller';
import { DepositsController } from './controllers/deposits.controller';

/**
 * 租约模块：签约/变更/激活/续租/退租与生命周期。
 * 单向依赖约定：leases → bills / checkouts；签约/激活/续租/退租这种跨域流程由编排服务负责，
 * LeasesService 只负责租约自身的规则。退租结算编排在 CheckoutService（B-7）。
 */
@Module({
  imports: [
    BillsModule,
    CheckoutsModule,
    LeaseDataModule,
    ApartmentsModule,
    TypeOrmModule.forFeature([
      Lease,
      LeaseFee,
      Deposit,
      DepositTransaction,
      Room,
      Tenant,
      Checkout,
      Settlement,
      Meter,
      MeterReading,
    ]),
  ],
  controllers: [LeasesController, DepositsController],
  providers: [
    LeasesService,
    LeaseLifecycleService,
    SignLeaseService,
    ActivateLeaseService,
    TerminateLeaseService,
    RenewLeaseService,
  ],
  exports: [LeasesService, LeaseLifecycleService, TerminateLeaseService],
})
export class LeasesModule {}

