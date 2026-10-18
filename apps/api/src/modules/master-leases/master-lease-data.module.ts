import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LandlordDepositTransaction } from './entities/landlord-deposit-transaction.entity';
import { LandlordDeposit } from './entities/landlord-deposit.entity';
import { MasterLease } from './entities/master-lease.entity';
import { LandlordDepositService } from './services/landlord-deposit.service';
import { MasterLeaseLifecycleService } from './services/master-lease-lifecycle.service';
import { MasterLeaseQueryService } from './services/master-lease-query.service';

/**
 * 拿房数据模块：向其他模块（如 expenses/checkouts）导出 MasterLease 只读查询、
 * LandlordDeposit 持久化与拿房合同生命周期，避免跨模块直接操作仓库。
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      MasterLease,
      LandlordDeposit,
      LandlordDepositTransaction,
    ]),
  ],
  providers: [
    MasterLeaseQueryService,
    LandlordDepositService,
    MasterLeaseLifecycleService,
  ],
  exports: [
    MasterLeaseQueryService,
    LandlordDepositService,
    MasterLeaseLifecycleService,
  ],
})
export class MasterLeaseDataModule {}
