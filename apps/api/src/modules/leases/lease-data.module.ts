import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Lease } from './entities/lease.entity';
import { LeaseQueryService } from './services/lease-query.service';

/**
 * 租约只读查询模块：向其他模块提供 Lease 查询入口。
 * 押金写入见 LeaseDepositModule，租约状态写入见 LeaseLifecycleModule。
 */
@Module({
  imports: [TypeOrmModule.forFeature([Lease])],
  providers: [LeaseQueryService],
  exports: [LeaseQueryService],
})
export class LeaseDataModule {}
