import { Module } from '@nestjs/common';
import { BillsModule } from '../bills/bills.module';
import { ExpensesModule } from '../expenses/expenses.module';
import { BillingScheduleService } from './billing-schedule.service';

/** 定时出账模块（B-10）：注册月度自动出账任务 */
@Module({
  imports: [BillsModule, ExpensesModule],
  providers: [BillingScheduleService],
})
export class BillingScheduleModule {}
