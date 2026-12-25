import { ExpenseItem } from '../entities/expense-item.entity';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { PaymentMethod } from '../../../shared/payment-method.enum';
import { LandlordDepositService } from '../../deposit-accounts';
import { MasterLeaseQueryService } from '../../master-leases';
import { MasterLease } from '../../master-leases/entities/master-lease.entity';
import { Disbursement } from '../entities/disbursement.entity';
import {
  Expense,
  ExpenseSource,
  ExpenseStatus,
} from '../entities/expense.entity';
import {
  assertExpensePaymentAllowed,
  ExpensePaymentsService,
} from './expense-payments.service';

type RepoMock = {
  findAndCount: jest.Mock;
  find: jest.Mock;
  findOne: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
  update: jest.Mock;
};

const createRepoMock = (): RepoMock => ({
  findAndCount: jest.fn(),
  find: jest.fn().mockResolvedValue([]),
  findOne: jest.fn(),
  create: jest.fn((data) => data),
  save: jest.fn((data) => Promise.resolve(data)),
  update: jest.fn(),
});

describe('assertExpensePaymentAllowed', () => {
  const base = {
    status: ExpenseStatus.UNPAID,
    totalAmount: 1000,
    paidAmount: 400,
  };

  it('已结清或作废的应付不可付款', () => {
    for (const status of [ExpenseStatus.PAID, ExpenseStatus.VOID]) {
      expect(() =>
        assertExpensePaymentAllowed({ ...base, status }, 100),
      ).toThrow(BadRequestException);
    }
  });

  it('金额必须大于 0 且不超过剩余应付', () => {
    expect(() => assertExpensePaymentAllowed(base, 0)).toThrow(
      BadRequestException,
    );
    expect(() => assertExpensePaymentAllowed(base, 601)).toThrow(
      BadRequestException,
    );
    expect(() => assertExpensePaymentAllowed(base, 600)).not.toThrow();
  });

  it('多付应付允许登记不超过差额的实际追回', () => {
    const overpaid = {
      status: ExpenseStatus.REFUND_PENDING,
      totalAmount: 800,
      paidAmount: 1000,
    };
    expect(() => assertExpensePaymentAllowed(overpaid, -200)).not.toThrow();
    expect(() => assertExpensePaymentAllowed(overpaid, -201)).toThrow(
      BadRequestException,
    );
    expect(() => assertExpensePaymentAllowed(base, -1)).toThrow(
      BadRequestException,
    );
  });
});

describe('ExpensePaymentsService', () => {
  let service: ExpensePaymentsService;
  let itemRepo: RepoMock;
  let expensesRepo: RepoMock;
  let disbursementsRepo: RepoMock;
  let masterLeaseRepo: RepoMock;
  let masterLeaseQueries: { findById: jest.Mock };
  let landlordDepositService: {
    syncPayFromExpense: jest.Mock;
    assertReversibleByMasterLease: jest.Mock;
  };

  beforeEach(async () => {
    itemRepo = createRepoMock();
    expensesRepo = createRepoMock();
    disbursementsRepo = createRepoMock();
    masterLeaseRepo = createRepoMock();
    masterLeaseQueries = { findById: jest.fn() };
    landlordDepositService = {
      syncPayFromExpense: jest.fn(),
      assertReversibleByMasterLease: jest.fn(),
    };

    const repoMap = new Map<unknown, RepoMock>([
      [Expense, expensesRepo],
      [ExpenseItem, itemRepo],
      [MasterLease, masterLeaseRepo],
      [Disbursement, disbursementsRepo],
    ]);
    const dataSource = {
      manager: { query: jest.fn().mockResolvedValue([]) },
      getRepository: jest.fn((entity) => repoMap.get(entity)),
      transaction: jest.fn((cb: (manager: unknown) => unknown) =>
        cb({
          getRepository: (entity: unknown) => repoMap.get(entity),
          query: jest.fn(),
        }),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        {
          provide: OutboxPublisher,
          useValue: { record: jest.fn().mockResolvedValue(undefined) },
        },
        ExpensePaymentsService,
        { provide: DataSource, useValue: dataSource },
        { provide: MasterLeaseQueryService, useValue: masterLeaseQueries },
        {
          provide: LandlordDepositService,
          useValue: landlordDepositService,
        },
      ],
    }).compile();
    service = module.get(ExpensePaymentsService);
  });

  describe('refreshExpenseTotals', () => {
    it('多笔付款指向相同应付时，按本页唯一应付编号批量补明细', async () => {
      const rows = ['a', 'b', 'a'].map((id, index) => ({
        id: String(index),
        expense: { id },
        paidBy: { passwordHash: 'hidden' },
      }));
      disbursementsRepo.findAndCount.mockResolvedValue([rows, 5]);
      const item = { id: 'detail', expenseId: 'a' };
      itemRepo.find.mockResolvedValue([item]);
      const page = await service.list({ page: 1, pageSize: 3 });
      expect(page.total).toBe(5);
      expect(page.items.map((row) => [row.id, row.expense.items])).toEqual([
        ['0', [item]],
        ['1', []],
        ['2', [item]],
      ]);
      expect(itemRepo.find).toHaveBeenCalledTimes(1);
      expect(itemRepo.find.mock.calls[0][0].where.expenseId.value).toEqual([
        'a',
        'b',
      ]);
      expect(page.items[0].paidBy).not.toHaveProperty('passwordHash');
    });
    it('期初已付与后续付款流水共同推导已付并结清', async () => {
      expensesRepo.findOne.mockResolvedValue({
        id: 'e1',
        status: ExpenseStatus.UNPAID,
        openingPaidAmount: 400,
        items: [{ amount: 1000 }],
        disbursements: [{ amount: 600 }],
      });

      await service.refreshExpenseTotals('e1');

      expect(expensesRepo.update).toHaveBeenCalledWith('e1', {
        totalAmount: 1000,
        paidAmount: 1000,
        status: ExpenseStatus.PAID,
      });
    });
  });

  describe('recordExpensePayment', () => {
    it('应付不存在时抛出 404', async () => {
      expensesRepo.findOne.mockResolvedValue(null);
      await expect(
        service.recordExpensePayment('e9', 'u1', {
          amount: 100,
          method: PaymentMethod.BANK_TRANSFER,
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('期初应付后续付款按剩余金额核销并保留期初已付', async () => {
      expensesRepo.findOne.mockResolvedValue({
        id: 'e1',
        status: ExpenseStatus.UNPAID,
        totalAmount: 1000,
        paidAmount: 400,
        openingPaidAmount: 400,
        items: [{ amount: 1000 }],
        disbursements: [{ amount: 600 }],
      });

      await service.recordExpensePayment('e1', 'u1', {
        amount: 600,
        method: PaymentMethod.BANK_TRANSFER,
      });

      expect(disbursementsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ expenseId: 'e1', amount: 600 }),
      );
      expect(expensesRepo.update).toHaveBeenCalledWith('e1', {
        totalAmount: 1000,
        paidAmount: 1000,
        status: ExpenseStatus.PAID,
      });
    });

    it('记录付款并回写应付总额（无抹零）', async () => {
      expensesRepo.findOne.mockResolvedValue({
        id: 'e1',
        status: ExpenseStatus.UNPAID,
        totalAmount: 1000,
        paidAmount: 0,
        items: [{ amount: 1000 }],
        disbursements: [],
      });
      const disbursement = await service.recordExpensePayment('e1', 'u1', {
        amount: 600,
        method: PaymentMethod.BANK_TRANSFER,
      });
      expect(disbursementsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          expenseId: 'e1',
          paidById: 'u1',
          amount: 600,
          method: PaymentMethod.BANK_TRANSFER,
        }),
      );
      expect(expensesRepo.findOne).toHaveBeenCalledTimes(4); // 目标、校验、刷新加锁及读取明细
      expect(disbursement.amount).toBe(600);
    });
  });

  describe('recordMasterLeasePayment（合同级分摊）', () => {
    it('拿房合同不存在时抛出 404', async () => {
      masterLeaseQueries.findById.mockResolvedValue(null);
      await expect(
        service.recordMasterLeasePayment('ml9', 'u1', {
          amount: 100,
          method: PaymentMethod.CASH,
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('同一 requestId 重放整个付款组，不重新分摊或新增流水', async () => {
      masterLeaseQueries.findById.mockResolvedValue({ id: 'ml1' });
      const previous = [
        {
          id: 'd1',
          expenseId: 'e1',
          expense: { masterLeaseId: 'ml1' },
          amount: 1000,
          method: PaymentMethod.CASH,
          note: null,
          paidAt: new Date(),
        },
        {
          id: 'd2',
          expenseId: 'e2',
          expense: { masterLeaseId: 'ml1' },
          amount: 200,
          method: PaymentMethod.CASH,
          note: null,
          paidAt: new Date(),
        },
      ];
      disbursementsRepo.find.mockResolvedValue(previous);

      const result = await service.recordMasterLeasePayment('ml1', 'u1', {
        requestId: 'request-1',
        amount: 1200,
        method: PaymentMethod.CASH,
      });

      expect(result).toEqual(previous);
      expect(expensesRepo.find).not.toHaveBeenCalled();
      expect(disbursementsRepo.save).not.toHaveBeenCalled();
    });

    it('同一 requestId 更改合同级付款金额时返回 409', async () => {
      masterLeaseQueries.findById.mockResolvedValue({ id: 'ml1' });
      disbursementsRepo.find.mockResolvedValue([
        {
          id: 'd1',
          expenseId: 'e1',
          expense: { masterLeaseId: 'ml1' },
          amount: 1200,
          method: PaymentMethod.CASH,
          note: null,
          paidAt: new Date(),
        },
      ]);

      await expect(
        service.recordMasterLeasePayment('ml1', 'u1', {
          requestId: 'request-1',
          amount: 1300,
          method: PaymentMethod.CASH,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('付款金额超过剩余应付合计时抛出 400', async () => {
      masterLeaseQueries.findById.mockResolvedValue({ id: 'ml1' });
      expensesRepo.find.mockResolvedValue([
        { id: 'e1', totalAmount: 1000, paidAmount: 900 },
      ]);
      await expect(
        service.recordMasterLeasePayment('ml1', 'u1', {
          amount: 200,
          method: PaymentMethod.CASH,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('按账期从旧到新分摊，优先填满旧应付', async () => {
      masterLeaseQueries.findById.mockResolvedValue({ id: 'ml1' });
      expensesRepo.find.mockResolvedValue([
        {
          id: 'e1',
          totalAmount: 1000,
          paidAmount: 0,
          status: ExpenseStatus.UNPAID,
        },
        {
          id: 'e2',
          totalAmount: 800,
          paidAmount: 0,
          status: ExpenseStatus.UNPAID,
        },
      ]);
      expensesRepo.findOne.mockImplementation(
        ({ where }: { where: { id: string } }) =>
          Promise.resolve({
            id: where.id,
            totalAmount: where.id === 'e1' ? 1000 : 800,
            paidAmount: 0,
            status: ExpenseStatus.UNPAID,
            items: [],
            disbursements: [],
          }),
      );
      const disbursements = await service.recordMasterLeasePayment(
        'ml1',
        'u1',
        { amount: 1200, method: PaymentMethod.BANK_TRANSFER },
      );
      expect(disbursements).toHaveLength(2);
      expect(disbursementsRepo.save).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ expenseId: 'e1', amount: 1000 }),
      );
      expect(disbursementsRepo.save).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ expenseId: 'e2', amount: 200 }),
      );
    });
  });

  describe('reverseDisbursement', () => {
    const original = {
      id: 'd1',
      expenseId: 'e1',
      amount: 400,
      method: PaymentMethod.BANK_TRANSFER,
      paidAt: new Date('2026-01-01T00:00:00Z'),
      reversalOfId: null,
      reversedAt: null,
      reversedById: null,
    };

    beforeEach(() => {
      disbursementsRepo.findOne.mockResolvedValue(original);
      // 第一次是冲正前的应付加锁查询，第二次是 refreshExpenseTotals 的关联加载
      expensesRepo.findOne
        .mockResolvedValueOnce({ id: 'e1' })
        .mockResolvedValue({
          id: 'e1',
          status: ExpenseStatus.PAID,
          items: [{ amount: 1000 }],
          disbursements: [{ amount: 1000 }, { amount: -1000 }],
        });
    });

    it('生成等额负向红冲流水，并在原流水上留痕', async () => {
      const reversal = await service.reverseDisbursement(
        'd1',
        'u1',
        '金额记错',
      );
      expect(disbursementsRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          expenseId: 'e1',
          paidById: 'u1',
          amount: -400,
          method: PaymentMethod.BANK_TRANSFER,
          reversalOfId: 'd1',
          note: '付款冲正：金额记错',
        }),
      );
      expect(disbursementsRepo.update).toHaveBeenCalledWith('d1', {
        reversedAt: expect.any(Date),
        reversedById: 'u1',
      });
      expect(reversal).toEqual(expect.objectContaining({ expenseId: 'e1' }));
    });

    it('回写应付已付与状态', async () => {
      await service.reverseDisbursement('d1', 'u1', '金额记错');
      expect(expensesRepo.update).toHaveBeenCalledWith('e1', {
        totalAmount: 1000,
        paidAmount: 0,
        status: ExpenseStatus.UNPAID,
      });
    });

    it('已冲正的流水不能重复冲正', async () => {
      disbursementsRepo.findOne.mockResolvedValue({
        ...original,
        reversedAt: new Date(),
      });
      await expect(
        service.reverseDisbursement('d1', 'u1', '重复冲正'),
      ).rejects.toThrow('该付款流水已冲正，不能重复冲正');
      expect(disbursementsRepo.save).not.toHaveBeenCalled();
    });

    it('负向红冲流水不可再冲正', async () => {
      disbursementsRepo.findOne.mockResolvedValue({
        ...original,
        amount: -400,
      });
      await expect(
        service.reverseDisbursement('d1', 'u1', '再冲正'),
      ).rejects.toThrow('仅正向付款流水可冲正，冲正流水不可再冲正');
    });

    it('押金应付在父合同锁内拒绝已处置押金的付款冲正', async () => {
      expensesRepo.findOne.mockReset();
      expensesRepo.findOne
        .mockResolvedValueOnce({
          id: 'e1',
          masterLeaseId: 'ml1',
          source: ExpenseSource.DEPOSIT,
        })
        .mockResolvedValueOnce({
          id: 'e1',
          masterLeaseId: 'ml1',
          source: ExpenseSource.DEPOSIT,
          status: ExpenseStatus.PAID,
        });
      landlordDepositService.assertReversibleByMasterLease.mockRejectedValue(
        new BadRequestException('房东押金已回收或扣减'),
      );

      await expect(
        service.reverseDisbursement('d1', 'u1', '已处置后冲正'),
      ).rejects.toThrow(BadRequestException);

      expect(masterLeaseRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'ml1' },
        lock: { mode: 'pessimistic_write' },
      });
      expect(
        landlordDepositService.assertReversibleByMasterLease,
      ).toHaveBeenCalledWith('ml1', expect.anything());
      expect(masterLeaseRepo.findOne.mock.invocationCallOrder[0]).toBeLessThan(
        landlordDepositService.assertReversibleByMasterLease.mock
          .invocationCallOrder[0],
      );
      expect(disbursementsRepo.save).not.toHaveBeenCalled();
    });

    it('流水不存在时抛出 404', async () => {
      disbursementsRepo.findOne.mockResolvedValue(null);
      await expect(
        service.reverseDisbursement('d1', 'u1', '不存在'),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
