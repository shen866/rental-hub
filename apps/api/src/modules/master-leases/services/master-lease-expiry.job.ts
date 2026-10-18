import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ExpireMasterLeasesService } from './expire-master-leases.service';

/**
 * 每日拿房合同到期流转（00:01，先于 00:05 出账）：
 * 结束日已过的 ACTIVE 合同置 EXPIRED，保留公寓占用与合同指针，
 * 不自动续租、不释放房源；续租/退房由经办人处理。
 */
@Injectable()
export class MasterLeaseExpiryJob {
  private readonly logger = new Logger(MasterLeaseExpiryJob.name);

  constructor(private readonly expireMasterLeases: ExpireMasterLeasesService) {}

  @Cron('1 0 * * *', { timeZone: 'Asia/Shanghai' })
  async runDaily(): Promise<void> {
    try {
      const result = await this.expireMasterLeases.expireMasterLeases();
      if (result.expiredCount > 0) {
        this.logger.log(
          `拿房合同到期 ${result.expiredCount} 份，已置为已到期：${result.masterLeaseIds.join(', ')}`,
        );
      }
    } catch (error) {
      this.logger.error('拿房合同到期流转失败', error as Error);
    }
  }
}
