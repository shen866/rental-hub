import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { LeaseLifecycleService } from '../leases/services/lease-lifecycle.service';

/**
 * 每日租约生命周期流转（F-21 自动续租）：
 * 每日 00:00 先于出账任务（00:05）执行——
 * 1. 到期自动续租：结束日已过且开启自动续租的生效租约转入「不定期」（无固定结束日）；
 * 2. 到期未续：关闭自动续租的已过期租约置 EXPIRED（继续占用出账，等待退租）。
 *
 * 幂等：不定期租约 endDate 为 null 不再命中；停机跨天后补跑只处理一次。
 */
@Injectable()
export class LeaseLifecycleScheduleService {
  private readonly logger = new Logger(LeaseLifecycleScheduleService.name);

  constructor(private readonly lifecycle: LeaseLifecycleService) {}

  @Cron('0 0 * * *')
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
