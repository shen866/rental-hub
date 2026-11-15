import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager, In, Not } from 'typeorm';
import { addMoney, subMoney } from '../../../common/utils/money.util';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';
import { ExpenseCategory } from '../entities/expense-item.entity';
import {
  Expense,
  ExpenseSource,
  ExpenseStatus,
} from '../entities/expense.entity';
import { ExpenseEngineService } from './expense-engine.service';
import { ExpensePaymentsService } from './expense-payments.service';

export type SettleMasterLeaseExpensesInput = {
  paymentAmount?: number;
  paymentMethod?: PaymentMethod;
};

export type MasterLeaseOutstanding = {
  outstanding: number;
  utilityOutstanding: number;
};

/**
 * 拿房终止时的应付结算（expenses 域）：补齐截至终止日的应付、登记本次付款，
 * 并返回未结差额与其中总表水电部分，供房东侧结算快照使用。
 */
@Injectable()
export class MasterLeaseExpenseSettlementService {
  constructor(
    private readonly expenseEngine: ExpenseEngineService,
    private readonly expensePayments: ExpensePaymentsService,
  ) {}

  async settleUpToTermination(
    masterLeaseId: string,
    input: SettleMasterLeaseExpensesInput,
    operatorId: string,
    manager: EntityManager,
  ): Promise<MasterLeaseOutstanding> {
    if (input.paymentAmount && !input.paymentMethod) {
      throw new BadRequestException('结清应付时必须指定付款方式');
    }
    await this.expenseEngine.billExpensesUpTo(masterLeaseId, {
      manager,
      forTermination: true,
    });
    if (input.paymentAmount) {
      await this.expensePayments.recordMasterLeasePayment(
        masterLeaseId,
        operatorId,
        { amount: input.paymentAmount, method: input.paymentMethod! },
        manager,
      );
    }
    return this.sumOutstanding(masterLeaseId, manager);
  }

  /** 未结应付差额与其中总表水电部分（清算快照口径） */
  private async sumOutstanding(
    masterLeaseId: string,
    manager: EntityManager,
  ): Promise<MasterLeaseOutstanding> {
    const expenses = await manager.getRepository(Expense).find({
      where: {
        masterLeaseId,
        source: In([ExpenseSource.CONTRACT, ExpenseSource.MANUAL]),
        status: Not(In([ExpenseStatus.VOID, ExpenseStatus.PAID])),
      },
      relations: { items: true },
    });
    let outstanding = 0;
    let utilityOutstanding = 0;
    for (const expense of expenses) {
      const expenseOutstanding = Math.max(
        0,
        subMoney(expense.totalAmount, expense.paidAmount),
      );
      outstanding = addMoney(outstanding, expenseOutstanding);
      const utilityAmount = addMoney(
        ...expense.items
          .filter((item) => item.category === ExpenseCategory.UTILITY)
          .map((item) => item.amount),
      );
      utilityOutstanding = addMoney(
        utilityOutstanding,
        Math.min(utilityAmount, expenseOutstanding),
      );
    }
    return { outstanding, utilityOutstanding };
  }
}
