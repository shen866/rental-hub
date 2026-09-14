import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ExpireMasterLeasesService } from '../master-leases';
import { LeaseLifecycleService } from '../leases';

/**
 * 每日生命周期流转（上海时区，先于出账任务 00:05 执行）：
 * 1. 租约到期分流（F-21 自动续租）：开启自动续租转入「不定期」；关闭的置 EXPIRED（继续占用出账）。
 * 2. 拿房合同到期：结束日已过的 ACTIVE 合同置 EXPIRED——保留公寓占用与合同指针，
 *    不自动续租、不释放房源，续租/退房由经办人处理。
 *
 * 幂等：两类流转都只命中转换前状态，停机跨天后补跑只处理一次。
 */
@Injectable()
export class LeaseLifecycleScheduleService {
  private readonly logger = new Logger(LeaseLifecycleScheduleService.name);

  constructor(
    private readonly lifecycle: LeaseLifecycleService,
    private readonly expireMasterLeases: ExpireMasterLeasesService,
  ) {}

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

    try {
      const masterLeases = await this.expireMasterLeases.expireMasterLeases();
      if (masterLeases.expiredCount > 0) {
        this.logger.log(
          `拿房合同到期 ${masterLeases.expiredCount} 份，已置为已到期：${masterLeases.masterLeaseIds.join(', ')}`,
        );
      }
    } catch (error) {
      this.logger.error('拿房合同到期流转失败', error as Error);
    }
  }
}
