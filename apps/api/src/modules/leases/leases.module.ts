import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApartmentsModule } from '../apartments/apartments.module';
import { Room } from '../apartments/entities/room.entity';
import { BillsModule } from '../bills/bills.module';
import { Tenant } from '../tenants/entities/tenant.entity';
import { LeasesService } from './services/leases.service';
import { ActivateLeaseService } from './services/activate-lease.service';
import { SignLeaseService } from './services/sign-lease.service';
import { RenewLeaseService } from './services/renew-lease.service';
import { FeeType } from './entities/fee-type.entity';
import { LeaseFee } from './entities/lease-fee.entity';
import { Lease } from './entities/lease.entity';
import { LeaseContract } from './entities/lease-contract.entity';
import { LeaseContractsService } from './services/lease-contracts.service';
import { LeaseDataModule } from './lease-data.module';
import { LeaseDepositModule } from './lease-deposit.module';
import { LeaseLifecycleModule } from './lease-lifecycle.module';
import { LeaseLifecycleJob } from './services/lease-lifecycle.job';
import { LeasesController } from './controllers/leases.controller';
import { LeaseContractsController } from './controllers/lease-contracts.controller';
import { DepositsController } from './controllers/deposits.controller';
import { FeeTypesController } from './controllers/fee-types.controller';
import { FeeTypesService } from './services/fee-types.service';

/**
 * 租约模块：签约/变更/激活/续租与生命周期。
 * 跨域约定：跨域读数据走对方 Data 模块（如 LeaseDataModule），跨域写联动走 events 领域事件，
 * 跨域服务引用经对方 index.ts 门面或 *.module.ts 模块类。退租（lease.terminate）编排归属
 * checkouts 域（CheckoutService，B-7），端点由 checkouts 的 LeaseTerminationController 提供。
 * LeasesService 只负责租约自身的规则；签约/激活在同一事务内同步调用 BillingEngineService。
 */
@Module({
  imports: [
    BillsModule,
    LeaseDataModule,
    LeaseDepositModule,
    LeaseLifecycleModule,
    ApartmentsModule,
    TypeOrmModule.forFeature([
      Lease,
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
    FeeTypesController,
  ],
  providers: [
    LeasesService,
    SignLeaseService,
    ActivateLeaseService,
    RenewLeaseService,
    LeaseContractsService,
    FeeTypesService,
    LeaseLifecycleJob,
  ],
})
export class LeasesModule {}
