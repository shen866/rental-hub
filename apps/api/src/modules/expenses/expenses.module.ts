import { UtilityMeterService } from './services/utility-meter.service';
import { UtilityMeterController } from './controllers/utility-meter.controller';
import { UtilityStatementsController } from './controllers/utility-statements.controller';
import { UtilityStatementsService } from './services/utility-statements.service';
import { UtilityStatement } from './entities/utility-statement.entity';
import { ExpenseAudit } from './entities/expense-audit.entity';
import { ManualExpensesService } from './services/manual-expenses.service';
import { BillingAttempt } from '../../shared/database/billing-attempt.entity';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MasterLeaseDataModule } from '../master-leases/master-lease-data.module';
import { MasterLeaseDepositModule } from '../deposit-accounts/master-lease-deposit.module';
import { MasterLeaseLifecycleModule } from '../master-leases/master-lease-lifecycle.module';
import { DisbursementsController } from './controllers/disbursements.controller';
import { ExpensesController } from './controllers/expenses.controller';
import { Disbursement } from './entities/disbursement.entity';
import { ExpenseItem } from './entities/expense-item.entity';
import { Expense } from './entities/expense.entity';
import { ExpenseEngineService } from './services/expense-engine.service';
import { ExpensePaymentsService } from './services/expense-payments.service';
import { ExpensesService } from './services/expenses.service';
import { MasterLeaseExpenseSettlementService } from './services/master-lease-expense-settlement.service';

/**
 * 应付模块：应付出账引擎（免租/递增）、经营支出、付款和历史水电原件查询。
 * 读取拿房合同走 MasterLeaseDataModule，押金写入走 MasterLeaseDepositModule，
 * 不直接操作其仓库。
 */
@Module({
  imports: [
    MasterLeaseDataModule,
    MasterLeaseDepositModule,
    MasterLeaseLifecycleModule,
    TypeOrmModule.forFeature([
      BillingAttempt,
      ExpenseAudit,
      UtilityStatement,
      Expense,
      ExpenseItem,
      Disbursement,
    ]),
  ],
  controllers: [
    UtilityMeterController,
    ExpensesController,
    UtilityStatementsController,
    DisbursementsController,
  ],
  providers: [
    UtilityMeterService,
    ManualExpensesService,
    ExpenseEngineService,
    UtilityStatementsService,
    ExpensePaymentsService,
    ExpensesService,
    MasterLeaseExpenseSettlementService,
  ],
  exports: [
    ManualExpensesService,
    ExpenseEngineService,
    ExpensePaymentsService,
    MasterLeaseExpenseSettlementService,
  ],
})
export class ExpensesModule {}
