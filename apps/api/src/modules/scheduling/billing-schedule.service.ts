import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ApplicationEventType } from '../events/domain-event';
import { DomainEventBus } from '../events/domain-event-bus.service';

/**
 * 每日自动出账触发（出账日对齐设计 v0.1 + ADR-002 出账事件驱动）：
 * 每日 00:05 发布 MonthlyBillingDue 应用事件，由 bills/expenses 模块
 * 监听器各自执行生成（幂等：同租约/合同同出账日已有未作废单据则跳过，
 * 停机恢复后当天自动补齐错过的出账日）；账单在各自出账日当天生成，
 * 不再每月 1 日集中提前出账。异常由监听器侧捕获记录（次日重试）。
 * 手动触发接口保留兜底（POST /bills/generate、POST /expenses/generate）。
 */
@Injectable()
export class BillingScheduleService {
  private readonly logger = new Logger(BillingScheduleService.name);

  constructor(private readonly bus: DomainEventBus) {}

  /** 每日 00:05 发布出账触发事件（出账日当天出账）；订阅者异常仅记录不中断触发方 */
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
