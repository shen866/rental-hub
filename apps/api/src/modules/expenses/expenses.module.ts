import { ExpenseAudit } from './entities/expense-audit.entity';
import { ManualExpensesService } from './services/manual-expenses.service';
import { BillingAttempt } from '../../shared/database/billing-attempt.entity';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApartmentsModule } from '../apartments/apartments.module';
import { MasterLeaseDataModule } from '../master-leases/master-lease-data.module';
import { DisbursementsController } from './controllers/disbursements.controller';
import { ExpensesController } from './controllers/expenses.controller';
import { MasterMeterReadingTasksController } from './controllers/master-meter-reading-tasks.controller';
import { MasterMeterReadingsController } from './controllers/master-meter-readings.controller';
import { Disbursement } from './entities/disbursement.entity';
import { ExpenseItem } from './entities/expense-item.entity';
import { Expense } from './entities/expense.entity';
import { ExpenseEngineService } from './services/expense-engine.service';
import { ExpenseEventListener } from './services/expense-listener.service';
import { ExpensePaymentsService } from './services/expense-payments.service';
import { ExpensesService } from './services/expenses.service';
import { MasterLeaseExpenseSettlementService } from './services/master-lease-expense-settlement.service';
import { MasterMeterService } from './services/master-meter.service';

/**
 * 应付模块：应付出账引擎（免租/递增）、付款、总表抄表。
 * 读取拿房合同与押金统一走 MasterLeaseDataModule 导出的
 * MasterLeaseQueryService / LandlordDepositService，不直接操作其仓库。
 */
@Module({
  imports: [
    ApartmentsModule,
    MasterLeaseDataModule,
    TypeOrmModule.forFeature([
      BillingAttempt,
      ExpenseAudit,
      Expense,
      ExpenseItem,
      Disbursement,
    ]),
  ],
  controllers: [
    ExpensesController,
    MasterMeterReadingsController,
    MasterMeterReadingTasksController,
    DisbursementsController,
  ],
  providers: [
    ManualExpensesService,
    ExpenseEngineService,
    ExpensePaymentsService,
    ExpensesService,
    MasterLeaseExpenseSettlementService,
    MasterMeterService,
    ExpenseEventListener,
  ],
  exports: [
    ExpenseEngineService,
    ExpensePaymentsService,
    ExpensesService,
    MasterLeaseExpenseSettlementService,
  ],
})
export class ExpensesModule {}
