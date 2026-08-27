import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ApplicationEventType } from '../../events/domain-event';
import { DomainEventBus } from '../../events/domain-event-bus.service';
import { ExpenseEngineService } from './expense-engine.service';

/**
 * 应付出账监听器（ADR-002 出账事件驱动）：
 * 订阅 MonthlyBillingDue 应用事件，触发 generateExpenses（幂等）。
 * 手动触发接口 POST /expenses/generate 保留兜底。
 */
@Injectable()
export class ExpenseEventListener implements OnModuleInit {
  private readonly logger = new Logger(ExpenseEventListener.name);

  constructor(
    private readonly bus: DomainEventBus,
    private readonly expenseEngine: ExpenseEngineService,
  ) {}

  onModuleInit(): void {
    this.bus.subscribe(
      ApplicationEventType.MonthlyBillingDue,
      async () => {
        const result = await this.expenseEngine.generateExpenses();
        this.logger.log(
          `应付出账完成：${result.expenseIds.length} 笔（${result.masterLeaseCount} 份合同）`,
        );
      },
    );
  }
}
