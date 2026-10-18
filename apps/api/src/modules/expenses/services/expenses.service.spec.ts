import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { UtilityBillingMode } from '../../master-leases/entities/master-lease.entity';
import { MasterLeaseLifecycleService } from '../../master-leases';
import { ExpenseCategory, ExpenseItem } from '../entities/expense-item.entity';
import { ExpenseAudit } from '../entities/expense-audit.entity';
import {
  Expense,
  ExpenseBillKind,
  ExpenseSource,
  ExpenseStatus,
} from '../entities/expense.entity';
import { Disbursement } from '../entities/disbursement.entity';
import { ExpensePaymentsService } from './expense-payments.service';
import { ExpensesService } from './expenses.service';

describe('ExpensesService.recordUtilityBill', () => {
  let service: ExpensesService;
  let expensesRepo: { findOne: jest.Mock; update: jest.Mock };
  let expenseItemsRepo: { update: jest.Mock };
  let expensePayments: { refreshExpenseTotals: jest.Mock };

  const landlordBillExpense = (overrides: Record<string, unknown> = {}) => ({
    id: 'e1',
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
        {
          provide: MasterLeaseLifecycleService,
          useValue: {
            advanceBillingCursor: jest.fn(),
            resetBillingCursorIfAfter: jest.fn(),
          },
        },
      ],
    }).compile();
    service = module.get(ExpensesService);
  });

  it('房东直缴 PENDING 应付：水电条目写实报金额并置 UNPAID', async () => {
    expensesRepo.findOne.mockResolvedValue(landlordBillExpense());
    await service.recordUtilityBill('e1', {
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
      service.recordUtilityBill('e1', {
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
      service.recordUtilityBill('e1', {
        waterAmount: 1,
        powerAmount: 1,
      }),
    ).rejects.toThrow('该合同为抄表结算，请通过抄表补齐水电');
  });

  it('应付不存在时抛出 404', async () => {
    expensesRepo.findOne.mockResolvedValue(null);
    await expect(
      service.recordUtilityBill('e1', {
        waterAmount: 1,
        powerAmount: 1,
      }),
    ).rejects.toThrow(NotFoundException);
  });
});

describe('ExpensesService.void / remove', () => {
  let service: ExpensesService;
  let expensesRepo: {
    findOne: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
  };
  let expenseItemsRepo: { update: jest.Mock; findBy: jest.Mock };
  let disbursementsRepo: { existsBy: jest.Mock; delete: jest.Mock };
  let expenseAuditsRepo: { save: jest.Mock };
  let expensePayments: { refreshExpenseTotals: jest.Mock };

  beforeEach(async () => {
    expensesRepo = { findOne: jest.fn(), update: jest.fn(), delete: jest.fn() };
    expenseItemsRepo = { update: jest.fn(), findBy: jest.fn() };
    disbursementsRepo = {
      existsBy: jest.fn().mockResolvedValue(false),
      delete: jest.fn(),
    };
    expenseAuditsRepo = { save: jest.fn() };
    expensePayments = { refreshExpenseTotals: jest.fn() };
    const repoMap = new Map<unknown, unknown>([
      [Expense, expensesRepo],
      [ExpenseItem, expenseItemsRepo],
      [Disbursement, disbursementsRepo],
      [ExpenseAudit, expenseAuditsRepo],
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
        {
          provide: MasterLeaseLifecycleService,
          useValue: {
            advanceBillingCursor: jest.fn(),
            resetBillingCursorIfAfter: jest.fn(),
          },
        },
      ],
    }).compile();
    service = module.get(ExpensesService);
  });

  it('作废：保留原金额与条目、状态置 VOID、记录操作审计', async () => {
    expensesRepo.findOne.mockResolvedValueOnce({
      id: 'e1',
      status: ExpenseStatus.UNPAID,
      totalAmount: 1000,
      paidAmount: 0,
      revision: 2,
    });
    expenseItemsRepo.findBy.mockResolvedValue([
      { id: 'i1', expenseId: 'e1', amount: 1000 },
    ]);
    await service.void('e1', 'operator-1');
    expect(expenseItemsRepo.update).not.toHaveBeenCalled();
    expect(expensesRepo.update).toHaveBeenCalledWith('e1', {
      status: ExpenseStatus.VOID,
      revision: 3,
    });
    expect(expenseAuditsRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        expenseId: 'e1',
        operatorId: 'operator-1',
        action: 'VOID',
        before: expect.objectContaining({ totalAmount: 1000 }),
      }),
    );
  });

  it('存在付款流水的应付不允许作废', async () => {
    expensesRepo.findOne.mockResolvedValue({
      id: 'e1',
      status: ExpenseStatus.UNPAID,
      totalAmount: 1000,
      paidAmount: 500,
    });
    disbursementsRepo.existsBy.mockResolvedValue(true);
    await expect(service.void('e1')).rejects.toThrow(
      '该应付存在付款流水，不能作废；请先冲正相关流水',
    );
    expect(expenseItemsRepo.update).not.toHaveBeenCalled();
  });

  it('无流水但有已付金额的应付不允许作废', async () => {
    expensesRepo.findOne.mockResolvedValue({
      id: 'e1',
      status: ExpenseStatus.UNPAID,
      totalAmount: 1000,
      paidAmount: 300,
    });
    await expect(service.void('e1')).rejects.toThrow(
      '该应付存在已付 ¥300.00，不能作废；请先调整已付',
    );
  });

  it('零额且无流水的已作废应付可删除，但绝不删除付款流水', async () => {
    expensesRepo.findOne.mockResolvedValue({
      id: 'e1',
      status: ExpenseStatus.VOID,
      totalAmount: 0,
      paidAmount: 0,
    });
    await service.remove('e1');
    expect(disbursementsRepo.delete).not.toHaveBeenCalled();
    expect(disbursementsRepo.existsBy).toHaveBeenCalledWith({
      expenseId: 'e1',
    });
    expect(expensesRepo.delete).toHaveBeenCalledWith('e1');
  });

  it('存在付款流水的零额已作废应付不允许删除（流水不可物理删除）', async () => {
    expensesRepo.findOne.mockResolvedValue({
      id: 'e1',
      status: ExpenseStatus.VOID,
      totalAmount: 0,
      paidAmount: 0,
    });
    disbursementsRepo.existsBy.mockResolvedValue(true);
    await expect(service.remove('e1')).rejects.toThrow(
      '该应付存在付款流水，不能删除；请先冲正相关流水',
    );
    expect(expensesRepo.delete).not.toHaveBeenCalled();
  });

  it('仅允许删除零额的 PAID / VOID 应付', async () => {
    expensesRepo.findOne.mockResolvedValue({
      id: 'e1',
      status: ExpenseStatus.UNPAID,
      totalAmount: 1000,
      paidAmount: 0,
    });
    await expect(service.remove('e1')).rejects.toThrow(BadRequestException);
  });
});

describe('ExpensesService.summary', () => {
  let service: ExpensesService;
  let expensesRepo: { find: jest.Mock };
  let disbursementsRepo: { find: jest.Mock };
  let expensePayments: { refreshExpenseTotals: jest.Mock };

  // 2026-08 账期：[2026-08-01, 2026-09-01)
  const MONTH_START = new Date('2026-08-01T00:00:00.000Z');
  const MONTH_END = new Date('2026-09-01T00:00:00.000Z');
  const BEFORE_MONTH = new Date('2026-07-31T00:00:00.000Z');
  const IN_MONTH = new Date('2026-08-15T00:00:00.000Z');

  const rentExpense = (overrides: Record<string, unknown> = {}) => ({
    id: 'e-rent',
    source: ExpenseSource.CONTRACT,
    billKind: ExpenseBillKind.RENT,
    status: ExpenseStatus.UNPAID,
    billingDate: IN_MONTH,
    totalAmount: 1000,
    paidAmount: 0,
    ...overrides,
  });

  const disbursement = (
    expense: Record<string, unknown>,
    overrides: Record<string, unknown> = {},
  ) => ({
    id: 'd-1',
    expenseId: 'e-1',
    amount: 100,
    paidAt: IN_MONTH,
    reversedAt: null,
    reversalOfId: null,
    expense: {
      source: ExpenseSource.CONTRACT,
      billKind: ExpenseBillKind.UTILITY,
      ...expense,
    },
    ...overrides,
  });

  beforeEach(async () => {
    expensesRepo = { find: jest.fn().mockResolvedValue([]) };
    disbursementsRepo = { find: jest.fn().mockResolvedValue([]) };
    expensePayments = { refreshExpenseTotals: jest.fn() };
    const repoMap = new Map<unknown, unknown>([
      [Expense, expensesRepo],
      [Disbursement, disbursementsRepo],
    ]);
    const dataSource = {
      getRepository: (entity: unknown) => repoMap.get(entity),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ExpensesService,
        { provide: DataSource, useValue: dataSource },
        { provide: ExpensePaymentsService, useValue: expensePayments },
        {
          provide: MasterLeaseLifecycleService,
          useValue: {
            advanceBillingCursor: jest.fn(),
            resetBillingCursorIfAfter: jest.fn(),
          },
        },
      ],
    }).compile();
    service = module.get(ExpensesService);
  });

  it('固定支出（房租）只归集合同租金账单：Σ 应付与 Σ 已付，剔除作废', async () => {
    expensesRepo.find.mockResolvedValue([
      rentExpense({ id: 'r1', totalAmount: 1000, paidAmount: 400 }),
      rentExpense({
        id: 'r2',
        status: ExpenseStatus.PAID,
        totalAmount: 2000,
        paidAmount: 2000,
      }),
      // VOID 不计入
      rentExpense({ id: 'r3', status: ExpenseStatus.VOID, totalAmount: 500 }),
      // 水电合同账单不计入房租
      rentExpense({
        id: 'u1',
        billKind: ExpenseBillKind.UTILITY,
        totalAmount: 300,
      }),
      // 手工支出不计入房租
      rentExpense({
        id: 'm1',
        source: ExpenseSource.MANUAL,
        billKind: null,
        totalAmount: 200,
      }),
    ]);

    const result = await service.summary('2026-08');

    expect(result.period).toBe('2026-08');
    expect(result.rent).toEqual({ payable: '3000.00', paid: '2400.00' });
    expect(expensesRepo.find).toHaveBeenCalledWith();
  });

  it('水电与其他支出按实际支付归集：按所属应付的 billKind / source 分类求和', async () => {
    disbursementsRepo.find.mockResolvedValue([
      disbursement({ billKind: ExpenseBillKind.UTILITY }, { amount: 100 }),
      disbursement({ billKind: ExpenseBillKind.UTILITY }, { amount: 35.5 }),
      // 手工支出（source = MANUAL，billKind 为 null）
      disbursement(
        { source: ExpenseSource.MANUAL, billKind: null },
        { amount: 50 },
      ),
      disbursement(
        { source: ExpenseSource.MANUAL, billKind: null },
        { amount: 20 },
      ),
    ]);

    const result = await service.summary('2026-08');

    expect(result.utility).toEqual({ paid: '135.50' });
    expect(result.other).toEqual({ paid: '70.00' });
    expect(disbursementsRepo.find).toHaveBeenCalledWith({
      relations: { expense: true },
    });
  });

  it('红冲流水不计入实际支付：被红冲原流水与红冲单都排除', async () => {
    disbursementsRepo.find.mockResolvedValue([
      // 被红冲的原流水（reversedAt 非空）
      disbursement(
        { billKind: ExpenseBillKind.UTILITY },
        { amount: 100, reversedAt: new Date('2026-08-20T00:00:00.000Z') },
      ),
      // 红冲单本身（reversalOfId 非空、负额）
      disbursement(
        { billKind: ExpenseBillKind.UTILITY },
        { amount: -100, reversalOfId: 'd-orig' },
      ),
      disbursement({ billKind: ExpenseBillKind.UTILITY }, { amount: 60 }),
    ]);

    const result = await service.summary('2026-08');

    expect(result.utility).toEqual({ paid: '60.00' });
  });

  it('账期边界：出账日 / 付款时间在月初（含）与次月初（不含）之间才计入', async () => {
    expensesRepo.find.mockResolvedValue([
      // 月初当天：计入
      rentExpense({
        id: 'r-start',
        billingDate: MONTH_START,
        totalAmount: 100,
        paidAmount: 100,
      }),
      // 次月初当天：不计入
      rentExpense({ id: 'r-end', billingDate: MONTH_END, totalAmount: 999 }),
      // 上月末：不计入
      rentExpense({
        id: 'r-before',
        billingDate: BEFORE_MONTH,
        totalAmount: 999,
      }),
    ]);
    disbursementsRepo.find.mockResolvedValue([
      // 月初 0 点：计入
      disbursement(
        { billKind: ExpenseBillKind.UTILITY },
        {
          amount: 10,
          paidAt: MONTH_START,
        },
      ),
      // 次月初 0 点：不计入
      disbursement(
        { billKind: ExpenseBillKind.UTILITY },
        {
          amount: 999,
          paidAt: MONTH_END,
        },
      ),
      // 上月末：不计入
      disbursement(
        { billKind: ExpenseBillKind.UTILITY },
        {
          amount: 999,
          paidAt: BEFORE_MONTH,
        },
      ),
    ]);

    const result = await service.summary('2026-08');

    expect(result.rent).toEqual({ payable: '100.00', paid: '100.00' });
    expect(result.utility).toEqual({ paid: '10.00' });
  });

  it('缺省账期为当前月，无数据时各项为 0.00', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-08-15T12:00:00.000Z'));

    const result = await service.summary();

    expect(result.period).toBe('2026-08');
    expect(result.rent).toEqual({ payable: '0.00', paid: '0.00' });
    expect(result.utility).toEqual({ paid: '0.00' });
    expect(result.other).toEqual({ paid: '0.00' });

    jest.useRealTimers();
  });
});
