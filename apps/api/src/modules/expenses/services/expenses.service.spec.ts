import { ManualExpenseType } from '../dto/manual-expense.dto';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { MasterLeaseLifecycleService } from '../../master-leases';
import { ExpenseItem } from '../entities/expense-item.entity';
import { ExpenseAudit } from '../entities/expense-audit.entity';
import {
  Expense,
  ExpenseBillKind,
  ExpenseSource,
  ExpenseStatus,
} from '../entities/expense.entity';
import { Disbursement } from '../entities/disbursement.entity';
import { ExpensesService } from './expenses.service';

describe('ExpensesService.void / remove', () => {
  let service: ExpensesService;
  let expensesRepo: {
    findOne: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
    existsBy: jest.Mock;
  };
  let expenseItemsRepo: { update: jest.Mock; findBy: jest.Mock };
  let disbursementsRepo: { existsBy: jest.Mock; delete: jest.Mock };
  let expenseAuditsRepo: { save: jest.Mock };

  beforeEach(async () => {
    expensesRepo = {
      findOne: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      existsBy: jest.fn().mockResolvedValue(false),
    };
    expenseItemsRepo = { update: jest.fn(), findBy: jest.fn() };
    disbursementsRepo = {
      existsBy: jest.fn().mockResolvedValue(false),
      delete: jest.fn(),
    };
    expenseAuditsRepo = { save: jest.fn() };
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

  it.each([ManualExpenseType.CLEANING, ManualExpenseType.OTHER])(
    '旧分类 %s 使用原值过滤计数和分页',
    async (expenseType) => {
      const query = {
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getCount: jest.fn().mockResolvedValue(0),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([]),
      };
      Object.assign(expensesRepo, { createQueryBuilder: () => query });
      expect(await service.list({ expenseType })).toEqual({
        items: [],
        total: 0,
      });
      expect(query.andWhere).toHaveBeenCalledWith(
        'expense.expenseType = :expenseType',
        { expenseType },
      );
      expect(query.andWhere.mock.invocationCallOrder[0]).toBeLessThan(
        query.getCount.mock.invocationCallOrder[0],
      );
    },
  );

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

  it('仍有净已付金额的应付不允许作废', async () => {
    expensesRepo.findOne.mockResolvedValue({
      id: 'e1',
      status: ExpenseStatus.UNPAID,
      totalAmount: 1000,
      paidAmount: 500,
    });
    disbursementsRepo.existsBy.mockResolvedValue(true);
    await expect(service.void('e1')).rejects.toThrow(
      '该应付存在已付 ¥500.00，不能作废；请先调整已付',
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

  it('完整冲正后净已付为零时允许作废并保留流水', async () => {
    expensesRepo.findOne.mockResolvedValue({
      id: 'e1',
      status: ExpenseStatus.UNPAID,
      totalAmount: 1000,
      paidAmount: 0,
      revision: 2,
    });
    disbursementsRepo.existsBy.mockResolvedValue(true);
    expenseItemsRepo.findBy.mockResolvedValue([]);

    await service.void('e1');

    expect(expensesRepo.update).toHaveBeenCalledWith('e1', {
      status: ExpenseStatus.VOID,
      revision: 3,
    });
  });
});

describe('ExpensesService.summary', () => {
  let service: ExpensesService;
  let expensesRepo: { find: jest.Mock };
  let disbursementsRepo: { find: jest.Mock };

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
    expect(result.totalPayable).toBe(3500);
    expect(result.rent).toEqual({ payable: '3000.00', paid: '2400.00' });
    expect(expensesRepo.find).toHaveBeenCalledWith({
      relations: { masterLease: true },
    });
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

    expect(result.totalPaid).toBe(205.5);
    expect(result.utility).toEqual({ paid: '135.50' });
    expect(result.other).toEqual({ paid: '70.00' });
    expect(disbursementsRepo.find).toHaveBeenCalledWith({
      relations: { expense: { masterLease: true } },
    });
  });

  it('按公寓汇总时，通过拿房合同归集未直接关联公寓的应付和付款', async () => {
    const contractExpense = {
      apartmentId: null,
      masterLease: { apartmentId: 'a1' },
    };
    const otherApartment = { masterLease: { apartmentId: 'a2' } };
    expensesRepo.find.mockResolvedValue([
      rentExpense({ ...contractExpense, paidAmount: 400 }),
      rentExpense(otherApartment),
    ]);
    disbursementsRepo.find.mockResolvedValue([
      disbursement(contractExpense, { amount: 60 }),
      disbursement(otherApartment, { amount: 90 }),
    ]);

    const result = await service.summary('2026-08', 'a1');

    expect(result.rent).toEqual({ payable: '1000.00', paid: '400.00' });
    expect(result.utility).toEqual({ paid: '60.00' });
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
