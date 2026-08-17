import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { UtilityBillingMode } from '../../master-leases/entities/master-lease.entity';
import { ExpenseCategory, ExpenseItem } from '../entities/expense-item.entity';
import { Expense, ExpenseStatus } from '../entities/expense.entity';
import { ExpensePaymentsService } from './expense-payments.service';
import { ExpensesService } from './expenses.service';

describe('ExpensesService.recordUtilityBill', () => {
  let service: ExpensesService;
  let expensesRepo: { findOne: jest.Mock; update: jest.Mock };
  let expenseItemsRepo: { update: jest.Mock };
  let expensePayments: { refreshExpenseTotals: jest.Mock };

  const landlordBillExpense = (overrides: Record<string, unknown> = {}) => ({
    id: 'e1',
    organizationId: 'org1',
    status: ExpenseStatus.PENDING,
    masterLease: { utilityBillingMode: UtilityBillingMode.LANDLORD_BILL },
    items: [
      { id: 'i1', category: ExpenseCategory.UTILITY, name: '水费', amount: 0 },
      { id: 'i2', category: ExpenseCategory.UTILITY, name: '电费', amount: 0 },
    ],
    ...overrides,
  });

  beforeEach(async () => {
    expensesRepo = { findOne: jest.fn(), update: jest.fn() };
    expenseItemsRepo = { update: jest.fn() };
    expensePayments = { refreshExpenseTotals: jest.fn() };
    const repoMap = new Map<unknown, unknown>([
      [Expense, expensesRepo],
      [ExpenseItem, expenseItemsRepo],
    ]);
    const dataSource = {
      getRepository: (entity: unknown) => repoMap.get(entity),
      transaction: (cb: (manager: unknown) => unknown) =>
        cb({ getRepository: (entity: unknown) => repoMap.get(entity) }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ExpensesService,
        { provide: DataSource, useValue: dataSource },
        { provide: ExpensePaymentsService, useValue: expensePayments },
      ],
    }).compile();
    service = module.get(ExpensesService);
  });

  it('房东直缴 PENDING 应付：水电条目写实报金额并置 UNPAID', async () => {
    expensesRepo.findOne.mockResolvedValue(landlordBillExpense());
    await service.recordUtilityBill('org1', 'e1', {
      waterAmount: 35.5,
      powerAmount: 88,
      note: '1 月账单',
    });
    expect(expenseItemsRepo.update).toHaveBeenCalledWith('i1', {
      amount: 35.5,
      note: '1 月账单',
    });
    expect(expenseItemsRepo.update).toHaveBeenCalledWith('i2', {
      amount: 88,
      note: '1 月账单',
    });
    expect(expensesRepo.update).toHaveBeenCalledWith('e1', {
      status: ExpenseStatus.UNPAID,
    });
    expect(expensePayments.refreshExpenseTotals).toHaveBeenCalledWith(
      'e1',
      expect.anything(),
    );
  });

  it('非 PENDING 状态不允许录入', async () => {
    expensesRepo.findOne.mockResolvedValue(
      landlordBillExpense({ status: ExpenseStatus.UNPAID }),
    );
    await expect(
      service.recordUtilityBill('org1', 'e1', {
        waterAmount: 1,
        powerAmount: 1,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('抄表结算合同提示走抄表补齐', async () => {
    expensesRepo.findOne.mockResolvedValue(
      landlordBillExpense({
        masterLease: { utilityBillingMode: UtilityBillingMode.METERED },
      }),
    );
    await expect(
      service.recordUtilityBill('org1', 'e1', {
        waterAmount: 1,
        powerAmount: 1,
      }),
    ).rejects.toThrow('该合同为抄表结算，请通过抄表补齐水电');
  });

  it('应付不存在时抛出 404', async () => {
    expensesRepo.findOne.mockResolvedValue(null);
    await expect(
      service.recordUtilityBill('org1', 'e1', {
        waterAmount: 1,
        powerAmount: 1,
      }),
    ).rejects.toThrow(NotFoundException);
  });
});
