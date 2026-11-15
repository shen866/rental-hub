import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { LeaseLifecycleService } from './lease-lifecycle.service';

@Injectable()
export class LeaseLifecycleJob implements OnApplicationBootstrap {
  private readonly logger = new Logger(LeaseLifecycleJob.name);

  constructor(private readonly lifecycle: LeaseLifecycleService) {}

  /** 启动时补齐停机期间的到期状态。 */
  async onApplicationBootstrap(): Promise<void> {
    await this.runDaily();
  }

  @Cron('0 0 * * *', { timeZone: 'Asia/Shanghai' })
  async runDaily(): Promise<void> {
    try {
      const renewed = await this.lifecycle.autoRenewExpiredLeases();
      const expired = await this.lifecycle.expireLeases();
      this.logger.log(
        `租约到期分流完成：自动续租 ${renewed.renewedCount}，待退租 ${expired.expiredCount}`,
      );
    } catch (error) {
      this.logger.error('每日租约生命周期流转失败', error as Error);
    }
  }
}
