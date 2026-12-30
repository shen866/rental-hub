import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource, EntityManager } from 'typeorm';
import { PaymentMethod } from '../../../shared/payment-method.enum';
import {
  LandlordDepositTransaction,
  LandlordDepositTransactionType,
} from '../entities/landlord-deposit-transaction.entity';
import {
  LandlordDeposit,
  LandlordDepositStatus,
} from '../entities/landlord-deposit.entity';
import { LandlordDepositService } from './landlord-deposit.service';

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
  find: jest.fn(),
  findOne: jest.fn(),
  create: jest.fn((data) => data),
  save: jest.fn((data) => Promise.resolve({ id: 'tx1', ...data })),
  update: jest.fn(),
});

describe('LandlordDepositService', () => {
  let service: LandlordDepositService;
  let depositsRepo: RepoMock;
  let transactionsRepo: RepoMock;
  let manager: EntityManager;

  const buildDeposit = (overrides: Partial<LandlordDeposit> = {}) =>
    ({
      id: 'd1',
      masterLeaseId: 'ml1',
      amount: 3000,
      paidAmount: 0,
      deductedAmount: 0,
      refundedAmount: 0,
      status: LandlordDepositStatus.UNPAID,
      ...overrides,
    }) as LandlordDeposit;

  beforeEach(async () => {
    depositsRepo = createRepoMock();
    transactionsRepo = createRepoMock();
    const repoMap = new Map<unknown, RepoMock>([
      [LandlordDeposit, depositsRepo],
      [LandlordDepositTransaction, transactionsRepo],
    ]);
    const getRepository = jest.fn((entity) => repoMap.get(entity));
    const dataSource = { getRepository };
    manager = { getRepository } as unknown as EntityManager;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LandlordDepositService,
        { provide: DataSource, useValue: dataSource },
      ],
    }).compile();
    service = module.get(LandlordDepositService);
  });

  describe('create', () => {
    it('先分页押金再补流水，保留主记录顺序和无流水的押金', async () => {
      depositsRepo.findAndCount.mockResolvedValue([
        [{ id: 'b' }, { id: 'a' }],
        3,
      ]);
      const rows = [
        { id: 't1', landlordDepositId: 'a' },
        { id: 't2', landlordDepositId: 'a' },
      ];
      transactionsRepo.find.mockResolvedValue(rows);
      const page = await service.list({ page: 1, pageSize: 2 });
      expect(page).toEqual({
        total: 3,
        items: [
          { id: 'b', transactions: [] },
          { id: 'a', transactions: rows },
        ],
      });
      const options = depositsRepo.findAndCount.mock.calls[0][0];
      expect(options.relations).not.toHaveProperty('transactions');
      expect(options.order).toEqual({ createdAt: 'DESC', id: 'DESC' });
      expect(transactionsRepo.find).toHaveBeenCalledTimes(1);
      expect(
        transactionsRepo.find.mock.calls[0][0].where.landlordDepositId.value,
      ).toEqual(['b', 'a']);
      expect(transactionsRepo.find.mock.calls[0][0].order).toEqual({
        paidAt: 'ASC',
        id: 'ASC',
      });
    });
    it('越界页保留总数且不查流水', async () => {
      depositsRepo.findAndCount.mockResolvedValue([[], 3]);
      expect(await service.list({ page: 3, pageSize: 2 })).toEqual({
        total: 3,
        items: [],
      });
      expect(transactionsRepo.find).not.toHaveBeenCalled();
    });
    it('新建押金记录初始为 UNPAID', async () => {
      await service.create({
        masterLeaseId: 'ml1',
        amount: 3000,
      });
      expect(depositsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          status: LandlordDepositStatus.UNPAID,
          amount: 3000,
        }),
      );
    });
  });

  describe('syncPayFromExpense（押金应付付款回写 PAY 流水）', () => {
    it('押金记录不存在时不处理', async () => {
      depositsRepo.findOne.mockResolvedValue(null);
      await service.syncPayFromExpense('ml1', 100);
      expect(transactionsRepo.save).not.toHaveBeenCalled();
    });

    it('按应付实付差额记 PAY 流水（带付款方式/流水关联）', async () => {
      depositsRepo.findOne.mockResolvedValue(buildDeposit());
      const saved: Array<Record<string, unknown>> = [];
      transactionsRepo.find.mockImplementation(() =>
        Promise.resolve([...saved]),
      );
      transactionsRepo.save.mockImplementation((data) => {
        const transaction = { id: 'tx1', ...data };
        saved.push(transaction);
        return Promise.resolve(transaction);
      });
      const paidAt = new Date('2026-01-01T00:00:00Z');
      await service.syncPayFromExpense('ml1', 3000, undefined, {
        id: 'dis1',
        method: PaymentMethod.BANK_TRANSFER,
        paidAt,
        operatorId: 'u1',
      });
      expect(transactionsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          landlordDepositId: 'd1',
          type: LandlordDepositTransactionType.PAY,
          amount: 3000,
          method: PaymentMethod.BANK_TRANSFER,
          disbursementId: 'dis1',
          operatorId: 'u1',
          paidAt,
          note: '押金应付付款',
        }),
      );
      expect(depositsRepo.update).toHaveBeenCalledWith(
        'd1',
        expect.objectContaining({
          paidAmount: 3000,
          status: LandlordDepositStatus.PAID,
        }),
      );
    });

    it('已结转部分不重复入账，仅对差额记 PAY', async () => {
      depositsRepo.findOne.mockResolvedValue(buildDeposit());
      transactionsRepo.find.mockResolvedValue([
        {
          type: LandlordDepositTransactionType.PAY,
          amount: 2000,
          disbursementId: null,
        },
      ]);
      await service.syncPayFromExpense('ml1', 1000, undefined, {
        id: 'dis2',
        method: PaymentMethod.CASH,
        paidAt: new Date('2026-01-02T00:00:00Z'),
        operatorId: 'u1',
      });
      expect(transactionsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          amount: 1000,
          disbursementId: 'dis2',
        }),
      );
    });

    it('付款冲回时记负向 PAY 流水', async () => {
      depositsRepo.findOne.mockResolvedValue(
        buildDeposit({ paidAmount: 3000 }),
      );
      transactionsRepo.find.mockResolvedValue([
        {
          type: LandlordDepositTransactionType.PAY,
          amount: 3000,
          disbursementId: 'dis1',
        },
      ]);
      await service.syncPayFromExpense('ml1', 1000, undefined, {
        id: 'dis3',
        method: PaymentMethod.CASH,
        paidAt: new Date('2026-01-03T00:00:00Z'),
        operatorId: 'u1',
      });
      expect(transactionsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          amount: -2000,
          note: '押金应付付款冲回',
        }),
      );
    });
  });

  describe('assertReversibleByMasterLease', () => {
    it.each([
      ['RECOVER', { refundedAmount: 100, deductedAmount: 0 }],
      ['DEDUCT', { refundedAmount: 0, deductedAmount: 100 }],
    ])('已发生 %s 的押金拒绝原付款冲正', async (_type, snapshot) => {
      depositsRepo.findOne.mockResolvedValue(buildDeposit(snapshot));

      await expect(
        service.assertReversibleByMasterLease('ml1', manager),
      ).rejects.toThrow(BadRequestException);
      expect(depositsRepo.findOne).toHaveBeenCalledWith({
        where: { masterLeaseId: 'ml1' },
        order: { createdAt: 'DESC' },
        lock: { mode: 'pessimistic_write' },
      });
    });

    it('未处置押金允许原付款冲正', async () => {
      depositsRepo.findOne.mockResolvedValue(buildDeposit());
      await expect(
        service.assertReversibleByMasterLease('ml1', manager),
      ).resolves.toBeUndefined();
    });
  });

  describe('refresh（§4.3 状态判定表，处置基准是实收 paidAmount）', () => {
    const refreshWith = async (
      depositOverrides: Partial<LandlordDeposit>,
      transactions: Array<{
        type: LandlordDepositTransactionType;
        amount: number;
      }>,
    ) => {
      depositsRepo.findOne.mockResolvedValue(buildDeposit(depositOverrides));
      transactionsRepo.find.mockResolvedValue(transactions);
      await service.refresh('d1');
      return depositsRepo.update.mock.calls[0][1] as Partial<LandlordDeposit>;
    };

    it('未付款 → UNPAID', async () => {
      const update = await refreshWith({}, []);
      expect(update.status).toBe(LandlordDepositStatus.UNPAID);
    });

    it('部分付款 → PARTIAL', async () => {
      const update = await refreshWith({}, [
        { type: LandlordDepositTransactionType.PAY, amount: 1000 },
      ]);
      expect(update).toEqual(
        expect.objectContaining({
          paidAmount: 1000,
          status: LandlordDepositStatus.PARTIAL,
        }),
      );
    });

    it('足额付款 → PAID', async () => {
      const update = await refreshWith({}, [
        { type: LandlordDepositTransactionType.PAY, amount: 3000 },
      ]);
      expect(update.status).toBe(LandlordDepositStatus.PAID);
    });

    it('处置完毕且发生过扣减 → DEDUCTED（优先级高于 REFUNDED）', async () => {
      const update = await refreshWith({}, [
        { type: LandlordDepositTransactionType.PAY, amount: 3000 },
        { type: LandlordDepositTransactionType.DEDUCT, amount: 500 },
        { type: LandlordDepositTransactionType.RECOVER, amount: 2500 },
      ]);
      expect(update).toEqual(
        expect.objectContaining({
          paidAmount: 3000,
          deductedAmount: 500,
          refundedAmount: 2500,
          status: LandlordDepositStatus.DEDUCTED,
        }),
      );
    });

    it('处置完毕且无扣减 → REFUNDED', async () => {
      const update = await refreshWith({}, [
        { type: LandlordDepositTransactionType.PAY, amount: 3000 },
        { type: LandlordDepositTransactionType.RECOVER, amount: 3000 },
      ]);
      expect(update.status).toBe(LandlordDepositStatus.REFUNDED);
    });

    it('处置中（部分回收）→ 保持 PAID，进度由金额字段表达', async () => {
      const update = await refreshWith({}, [
        { type: LandlordDepositTransactionType.PAY, amount: 3000 },
        { type: LandlordDepositTransactionType.RECOVER, amount: 1000 },
      ]);
      expect(update).toEqual(
        expect.objectContaining({
          refundedAmount: 1000,
          status: LandlordDepositStatus.PAID,
        }),
      );
    });
  });
});
