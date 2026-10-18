import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Deposit } from './entities/deposit.entity';
import { Lease } from './entities/lease.entity';
import { DepositService } from './services/deposit.service';
import { LeaseLifecycleService } from './services/lease-lifecycle.service';
import { LeaseQueryService } from './services/lease-query.service';

/**
 * 租约数据与生命周期模块：向其他模块（如 bills/checkouts）导出 Lease 只读查询、
 * Deposit 持久化与租约状态变更，避免跨模块直接操作 TypeORM 仓库造成反向耦合。
 */
@Module({
  imports: [TypeOrmModule.forFeature([Lease, Deposit])],
  providers: [LeaseQueryService, DepositService, LeaseLifecycleService],
  exports: [LeaseQueryService, DepositService, LeaseLifecycleService],
})
export class LeaseDataModule {}
