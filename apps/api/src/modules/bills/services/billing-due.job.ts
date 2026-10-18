import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ApplicationEventType } from '../../events/domain-event';
import { DomainEventBus } from '../../events/domain-event-bus.service';

/**
 * 每日应收/应付出账触发（bills 域）：00:05 发布 MonthlyBillingDue 应用事件，
 * 由 bills/expenses 的监听器各自执行生成。生命周期任务在 00:00/00:01 先完成
 * 合同到期分流，保证出账基于当天最新的合同状态。
 */
@Injectable()
export class BillingDueJob {
  private readonly logger = new Logger(BillingDueJob.name);

  constructor(private readonly bus: DomainEventBus) {}

  @Cron('5 0 * * *', { timeZone: 'Asia/Shanghai' })
  async generateDaily(): Promise<void> {
    try {
      await this.bus.publish(ApplicationEventType.MonthlyBillingDue, {
        triggeredAt: new Date(),
      });
      this.logger.log('每日自动出账触发事件已发布（billing.monthly.due）');
    } catch (error) {
      this.logger.error('月度自动出账触发失败', error as Error);
    }
  }
}
