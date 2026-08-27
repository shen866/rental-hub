import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ApplicationEventType } from '../events/domain-event';
import { DomainEventBus } from '../events/domain-event-bus.service';

/**
 * 月度自动出账触发（B-10 / F-12 / C1 决策 + ADR-002 出账事件驱动）：
 * 每月 1 日 00:00 发布 MonthlyBillingDue 应用事件，
 * 由 bills/expenses 模块监听器各自执行生成（幂等：同租约/合同同出账日
 * 已有未作废单据则跳过）；异常由监听器侧捕获记录（下月重试）。
 * 手动触发接口保留兜底（POST /bills/generate、POST /expenses/generate）。
 */
@Injectable()
export class BillingScheduleService {
  private readonly logger = new Logger(BillingScheduleService.name);

  constructor(private readonly bus: DomainEventBus) {}

  /** 每月 1 日 00:00 发布出账触发事件；订阅者异常仅记录不中断触发方 */
  @Cron('0 0 1 * *')
  async generateMonthly(): Promise<void> {
    try {
      await this.bus.publish(ApplicationEventType.MonthlyBillingDue, {
        triggeredAt: new Date(),
      });
      this.logger.log('月度自动出账触发事件已发布（billing.monthly.due）');
    } catch (error) {
      this.logger.error('月度自动出账触发失败', error as Error);
    }
  }
}
