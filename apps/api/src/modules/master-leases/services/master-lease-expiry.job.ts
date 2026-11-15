import { ExpireMasterLeasesService } from './expire-master-leases.service';
import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';

@Injectable()
export class MasterLeaseExpiryJob implements OnApplicationBootstrap {
  private readonly logger = new Logger(MasterLeaseExpiryJob.name);

  constructor(private readonly expireMasterLeases: ExpireMasterLeasesService) {}

  /** 按业务日期将已超过合同结束日的合同标记为到期。 */
  /** 启动时补齐停机期间的到期状态。 */
  async onApplicationBootstrap(): Promise<void> {
    await this.runDaily();
  }

  @Cron('1 0 * * *', { timeZone: 'Asia/Shanghai' })
  async runDaily(): Promise<void> {
    try {
      const result = await this.expireMasterLeases.expireMasterLeases();
      if (result.expiredCount > 0)
        this.logger.log(
          `拿房合同到期 ${result.expiredCount} 份，已置为已到期：${result.masterLeaseIds.join(', ')}`,
        );
    } catch (error) {
      this.logger.error('拿房合同生命周期流转失败', error as Error);
    }
  }
}
