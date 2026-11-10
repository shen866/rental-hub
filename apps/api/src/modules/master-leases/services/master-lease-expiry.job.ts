import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ActivateMasterLeaseService } from './activate-master-lease.service';
import { ExpireMasterLeasesService } from './expire-master-leases.service';
import { MasterLeasesService } from './master-leases.service';

@Injectable()
export class MasterLeaseExpiryJob {
  private readonly logger = new Logger(MasterLeaseExpiryJob.name);

  constructor(
    private readonly expireMasterLeases: ExpireMasterLeasesService,
    private readonly masterLeases: MasterLeasesService,
    private readonly activateMasterLease: ActivateMasterLeaseService,
  ) {}

  /** 先到生效日激活，再处理到期合同，确保周期出账基于有效上游合同。 */
  @Cron('1 0 * * *', { timeZone: 'Asia/Shanghai' })
  async runDaily(): Promise<void> {
    try {
      const dueDrafts = await this.masterLeases.findDueDrafts();
      for (const draft of dueDrafts)
        await this.activateMasterLease.execute(draft.id);
      if (dueDrafts.length > 0)
        this.logger.log(`已自动激活 ${dueDrafts.length} 份到生效日的拿房合同`);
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
