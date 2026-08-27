import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { BillingEngineService } from '../bills/services/billing-engine.service';
import { ExpenseEngineService } from '../expenses/services/expense-engine.service';

/**
 * 月度自动出账（B-10 / F-12 / C1 决策）：
 * 每月 1 日 00:00 自动生成应收账单（bills）与应付（expenses），
 * 复用 generate 幂等逻辑（同租约/合同同出账日已有未作废单据则跳过）；
 * 手动触发接口保留兜底（POST /bills/generate、POST /expenses/generate）。
 */
@Injectable()
export class BillingScheduleService {
  private readonly logger = new Logger(BillingScheduleService.name);

  constructor(
    private readonly billingEngine: BillingEngineService,
    private readonly expenseEngine: ExpenseEngineService,
  ) {}

  /** 每月 1 日 00:00 出账；异常仅记录不中断（下月重试，幂等保证不重复） */
  @Cron('0 0 1 * *')
  async generateMonthly(): Promise<void> {
    try {
      const bills = await this.billingEngine.generateCurrentBills();
      const expenses = await this.expenseEngine.generateExpenses();
      this.logger.log(
        `月度自动出账完成：应收 ${bills.billIds.length} 笔（${bills.leaseCount} 份租约），` +
          `应付 ${expenses.expenseIds.length} 笔（${expenses.masterLeaseCount} 份合同）`,
      );
    } catch (error) {
      this.logger.error('月度自动出账失败', error as Error);
    }
  }
}
