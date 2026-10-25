import { BadRequestException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';
import { ExpenseCategory } from '../entities/expense-item.entity';
import { ExpenseEngineService } from './expense-engine.service';
import { ExpensePaymentsService } from './expense-payments.service';
import { MasterLeaseExpenseSettlementService } from './master-lease-expense-settlement.service';

describe('MasterLeaseExpenseSettlementService', () => {
  let service: MasterLeaseExpenseSettlementService;
  let expenseEngine: { billExpensesUpTo: jest.Mock };
  let expensePayments: { recordMasterLeasePayment: jest.Mock };
  let expenseRepo: { find: jest.Mock };
  let manager: EntityManager;

  beforeEach(() => {
    expenseEngine = { billExpensesUpTo: jest.fn() };
    expensePayments = { recordMasterLeasePayment: jest.fn() };
    expenseRepo = { find: jest.fn() };
    manager = {
      getRepository: jest.fn(() => expenseRepo),
    } as unknown as EntityManager;
    service = new MasterLeaseExpenseSettlementService(
      expenseEngine as unknown as ExpenseEngineService,
      expensePayments as unknown as ExpensePaymentsService,
    );
  });

  it('结清应付必须指定付款方式', async () => {
    await expect(
      service.settleUpToTermination(
        'ml1',
        { paymentAmount: 100 },
        'u1',
        manager,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(expenseEngine.billExpensesUpTo).not.toHaveBeenCalled();
  });

  it('补齐应付、登记付款并返回未结差额与水电部分', async () => {
    expenseRepo.find.mockResolvedValue([
      {
        totalAmount: 1000,
        paidAmount: 600,
        items: [
          { category: ExpenseCategory.RENT, amount: 800 },
          { category: ExpenseCategory.UTILITY, amount: 200 },
        ],
      },
    ]);

    const result = await service.settleUpToTermination(
      'ml1',
      { paymentAmount: 600, paymentMethod: PaymentMethod.BANK_TRANSFER },
      'u1',
      manager,
    );

    expect(expenseEngine.billExpensesUpTo).toHaveBeenCalledWith('ml1', {
      manager,
      forTermination: true,
    });
    expect(expensePayments.recordMasterLeasePayment).toHaveBeenCalledWith(
      'ml1',
      'u1',
      { amount: 600, method: PaymentMethod.BANK_TRANSFER },
      manager,
    );
    expect(expenseRepo.find).toHaveBeenCalledWith(
      expect.objectContaining({ relations: { items: true } }),
    );
    expect(result).toEqual({ outstanding: 400, utilityOutstanding: 200 });
  });

  it('未指定付款金额时只补齐应付并汇总未结', async () => {
    expenseRepo.find.mockResolvedValue([
      {
        totalAmount: 500,
        paidAmount: 0,
        items: [{ category: ExpenseCategory.RENT, amount: 500 }],
      },
    ]);

    const result = await service.settleUpToTermination(
      'ml1',
      {},
      'u1',
      manager,
    );

    expect(expensePayments.recordMasterLeasePayment).not.toHaveBeenCalled();
    expect(result).toEqual({ outstanding: 500, utilityOutstanding: 0 });
  });
});
