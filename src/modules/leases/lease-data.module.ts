import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Deposit } from './entities/deposit.entity';
import { Lease } from './entities/lease.entity';
import { DepositService } from './services/deposit.service';
import { LeaseQueryService } from './services/lease-query.service';

/**
 * 租约数据访问模块：向其他模块（如 bills）导出 Lease 只读查询与 Deposit 持久化，
 * 避免跨模块直接操作 TypeORM 仓库造成反向耦合。
 */
@Module({
  imports: [TypeOrmModule.forFeature([Lease, Deposit])],
  providers: [LeaseQueryService, DepositService],
  exports: [LeaseQueryService, DepositService],
})
export class LeaseDataModule {}
