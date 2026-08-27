import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ApplicationEventType } from '../../events/domain-event';
import { DomainEventBus } from '../../events/domain-event-bus.service';
import { BillingEngineService } from './billing-engine.service';

/**
 * 应收出账监听器（ADR-002 出账事件驱动）：
 * 订阅 MonthlyBillingDue 应用事件，触发 generateCurrentBills（幂等）。
 * 手动触发接口 POST /bills/generate 保留兜底。
 */
@Injectable()
export class BillingEventListener implements OnModuleInit {
  private readonly logger = new Logger(BillingEventListener.name);

  constructor(
    private readonly bus: DomainEventBus,
    private readonly billingEngine: BillingEngineService,
  ) {}

  onModuleInit(): void {
    this.bus.subscribe(
      ApplicationEventType.MonthlyBillingDue,
      async () => {
        const result = await this.billingEngine.generateCurrentBills();
        this.logger.log(
          `应收出账完成：${result.billIds.length} 笔（${result.leaseCount} 份租约）`,
        );
      },
    );
  }
}
