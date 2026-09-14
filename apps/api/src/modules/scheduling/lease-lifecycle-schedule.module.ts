import { Module } from '@nestjs/common';
import { MasterLeasesModule } from '../master-leases/master-leases.module';
import { LeasesModule } from '../leases/leases.module';
import { LeaseLifecycleScheduleService } from './lease-lifecycle-schedule.service';

/** 生命周期定时模块（F-21 自动续租 + 拿房合同到期）：注册每日到期流转任务 */
@Module({
  imports: [LeasesModule, MasterLeasesModule],
  providers: [LeaseLifecycleScheduleService],
})
export class LeaseLifecycleScheduleModule {}
