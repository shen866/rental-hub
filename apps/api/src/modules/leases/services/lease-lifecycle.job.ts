import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { LeaseLifecycleService } from './lease-lifecycle.service';

/**
 * 每日租约到期分流（00:00，先于拿房合同到期与出账）：
 * 开启自动续租 → 不定期；关闭 → EXPIRED（继续占用出账）。
 * 幂等：只命中转换前状态，停机跨天补跑只处理一次。
 */
@Injectable()
export class LeaseLifecycleJob {
  private readonly logger = new Logger(LeaseLifecycleJob.name);

  constructor(private readonly lifecycle: LeaseLifecycleService) {}

  @Cron('0 0 * * *', { timeZone: 'Asia/Shanghai' })
  async runDaily(): Promise<void> {
    try {
      const renewed = await this.lifecycle.autoRenewExpiredLeases();
      const expired = await this.lifecycle.expireLeases();
      if (renewed.renewedCount > 0) {
        this.logger.log(
          `到期自动续租 ${renewed.renewedCount} 份租约，转入不定期：${renewed.leaseIds.join(', ')}`,
        );
      }
      if (expired.expiredCount > 0) {
        this.logger.log(
          `到期未续 ${expired.expiredCount} 份租约，已置为已到期`,
        );
      }
    } catch (error) {
      this.logger.error('每日租约生命周期流转失败', error as Error);
    }
  }
}
