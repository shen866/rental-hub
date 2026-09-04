import { Module } from '@nestjs/common';
import { LeasesModule } from '../leases/leases.module';
import { LeaseLifecycleScheduleService } from './lease-lifecycle-schedule.service';

/** 租约生命周期定时模块（F-21 自动续租）：注册每日到期流转任务 */
@Module({
  imports: [LeasesModule],
  providers: [LeaseLifecycleScheduleService],
})
export class LeaseLifecycleScheduleModule {}
