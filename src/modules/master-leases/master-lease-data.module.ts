import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LandlordDepositTransaction } from './entities/landlord-deposit-transaction.entity';
import { LandlordDeposit } from './entities/landlord-deposit.entity';
import { MasterLease } from './entities/master-lease.entity';
import { LandlordDepositService } from './services/landlord-deposit.service';
import { MasterLeaseQueryService } from './services/master-lease-query.service';

/**
 * 拿房数据访问模块：向其他模块（如 expenses）导出 MasterLease 只读查询与
 * LandlordDeposit 持久化，避免跨模块直接操作 TypeORM 仓库造成反向耦合。
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      MasterLease,
      LandlordDeposit,
      LandlordDepositTransaction,
    ]),
  ],
  providers: [MasterLeaseQueryService, LandlordDepositService],
  exports: [MasterLeaseQueryService, LandlordDepositService],
})
export class MasterLeaseDataModule {}
