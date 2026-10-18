import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Lease } from './entities/lease.entity';
import { LeaseLifecycleService } from './services/lease-lifecycle.service';

/** 租约生命周期写入模块：退租状态流转与到期分流。 */
@Module({
  imports: [TypeOrmModule.forFeature([Lease])],
  providers: [LeaseLifecycleService],
  exports: [LeaseLifecycleService],
})
export class LeaseLifecycleModule {}
