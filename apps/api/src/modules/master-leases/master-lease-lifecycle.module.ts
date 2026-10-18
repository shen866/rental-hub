import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MasterLease } from './entities/master-lease.entity';
import { MasterLeaseLifecycleService } from './services/master-lease-lifecycle.service';

/** 拿房合同生命周期写入模块：终止/终止中状态流转与作废恢复。 */
@Module({
  imports: [TypeOrmModule.forFeature([MasterLease])],
  providers: [MasterLeaseLifecycleService],
  exports: [MasterLeaseLifecycleService],
})
export class MasterLeaseLifecycleModule {}
