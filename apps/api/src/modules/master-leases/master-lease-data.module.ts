import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MasterLease } from './entities/master-lease.entity';
import { MasterLeaseQueryService } from './services/master-lease-query.service';

/**
 * 拿房合同只读查询模块：向其他模块提供 MasterLease 查询入口。
 * 押金写入见 MasterLeaseDepositModule，合同状态写入见 MasterLeaseLifecycleModule。
 */
@Module({
  imports: [TypeOrmModule.forFeature([MasterLease])],
  providers: [MasterLeaseQueryService],
  exports: [MasterLeaseQueryService],
})
export class MasterLeaseDataModule {}
