import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { PaymentMethod } from '../../bills/entities/payment.entity';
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
  find: jest.Mock;
  findOne: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
  update: jest.Mock;
};

const createRepoMock = (): RepoMock => ({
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

  const buildDeposit = (overrides: Partial<LandlordDeposit> = {}) =>
    ({
      id: 'd1',
      organizationId: 'org1',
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
    const dataSource = {
      getRepository: jest.fn((entity) => repoMap.get(entity)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LandlordDepositService,
        { provide: DataSource, useValue: dataSource },
      ],
    }).compile();
    service = module.get(LandlordDepositService);
  });

  describe('create', () => {
    it('新建押金记录初始为 UNPAID', async () => {
      await service.create({
        organizationId: 'org1',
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

  describe('pay（PAY 流水是唯一事实源，不经应付）', () => {
    it('押金记录不存在时抛出 404', async () => {
      depositsRepo.findOne.mockResolvedValue(null);
      await expect(
        service.pay('ml1', { amount: 100, method: PaymentMethod.CASH }),
      ).rejects.toThrow(NotFoundException);
    });

    it('支付金额不能超过押金未付部分', async () => {
      depositsRepo.findOne.mockResolvedValue(
        buildDeposit({ paidAmount: 2500 }),
      );
      await expect(
        service.pay('ml1', { amount: 600, method: PaymentMethod.CASH }),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.pay('ml1', { amount: 0, method: PaymentMethod.CASH }),
      ).rejects.toThrow(BadRequestException);
    });

    it('记录 PAY 流水（自带 method/paidAt）并重算快照', async () => {
      const deposit = buildDeposit();
      depositsRepo.findOne.mockResolvedValue(deposit);
      transactionsRepo.find.mockResolvedValue([
        { type: LandlordDepositTransactionType.PAY, amount: 3000 },
      ]);
      await service.pay('ml1', {
        amount: 3000,
        method: PaymentMethod.BANK_TRANSFER,
        note: '签约付款',
      });
      expect(transactionsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          landlordDepositId: 'd1',
          type: LandlordDepositTransactionType.PAY,
          amount: 3000,
          method: PaymentMethod.BANK_TRANSFER,
          note: '签约付款',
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
