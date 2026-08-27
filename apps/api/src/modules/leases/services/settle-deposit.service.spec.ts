import { Test, TestingModule } from '@nestjs/testing';
import { DataSource, EntityManager } from 'typeorm';
import { Bill, BillSource, BillStatus } from '../../bills/entities/bill.entity';
import { Payment } from '../../bills/entities/payment.entity';
import { PaymentsService } from '../../bills/services/payments.service';
import { Deposit, DepositStatus } from '../entities/deposit.entity';
import { DepositService } from './deposit.service';
import { SettleDepositService } from './settle-deposit.service';
import { OutboxPublisher } from '../../events/outbox-publisher.service';

type RepoMock = {
  find: jest.Mock;
  findOne: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
  update: jest.Mock;
};

const createRepoMock = (idSeq: () => string): RepoMock => ({
  find: jest.fn(),
  findOne: jest.fn(),
  create: jest.fn((data) => data),
  save: jest.fn((data) =>
    Array.isArray(data)
      ? data.map((item) => ({ id: idSeq(), ...item }))
      : { id: idSeq(), ...data },
  ),
  update: jest.fn(),
});

const buildDeposit = (overrides: Partial<Deposit> = {}): Deposit =>
  ({
    id: 'd1',
    leaseId: 'l1',
    type: 'ROOM',
    amount: 2000,
    paidAmount: 2000,
    refundedAmount: 0,
    deductedAmount: 0,
    status: DepositStatus.PAID,
    ...overrides,
  }) as Deposit;

const buildBill = (overrides: Partial<Bill> = {}): Bill =>
  ({
    id: 'b1',
    leaseId: 'l1',
    source: BillSource.PERIODIC,
    status: BillStatus.UNPAID,
    totalAmount: 500,
    paidAmount: 0,
    ...overrides,
  }) as Bill;

describe('SettleDepositService（押金抵扣 / 多退少补 / 倒欠）', () => {
  let service: SettleDepositService;
  let billsRepo: RepoMock;
  let paymentsRepo: RepoMock;
  let depositService: {
    findByLeaseId: jest.Mock;
    syncChargeFromBill: jest.Mock;
    recordTransaction: jest.Mock;
  };
  let paymentsService: { refreshBillTotals: jest.Mock };
  let manager: EntityManager;

  beforeEach(async () => {
    let seq = 0;
    billsRepo = createRepoMock(() => `b${++seq}`);
    paymentsRepo = createRepoMock(() => `p${++seq}`);
    depositService = {
      findByLeaseId: jest.fn(),
      syncChargeFromBill: jest.fn(),
      recordTransaction: jest.fn((input) => ({ id: `t${++seq}`, ...input })),
    };
    paymentsService = { refreshBillTotals: jest.fn() };

    const repoMap = new Map<unknown, RepoMock>([
      [Bill, billsRepo],
      [Payment, paymentsRepo],
    ]);
    const getRepository = jest.fn((entity: unknown) => repoMap.get(entity));
    manager = { getRepository } as never;
    const dataSource = {
      getRepository,
      transaction: jest.fn(
        (cb: (manager: EntityManager) => unknown) => cb(manager),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SettleDepositService,
        { provide: DataSource, useValue: dataSource },
        { provide: DepositService, useValue: depositService },
        { provide: PaymentsService, useValue: paymentsService },
        { provide: OutboxPublisher, useValue: { record: jest.fn() } },
      ],
    }).compile();
    service = module.get(SettleDepositService);
  });

  it('多退：押金抵扣未结账单后余款退回', async () => {
    const deposit = buildDeposit({ paidAmount: 2000 });
    depositService.findByLeaseId
      .mockResolvedValueOnce([deposit]) // initial
      .mockResolvedValueOnce([deposit]) // after sync
      .mockResolvedValueOnce([
        buildDeposit({ paidAmount: 2000, deductedAmount: 500 }),
      ]); // refreshed
    billsRepo.find
      .mockResolvedValueOnce([buildBill({ totalAmount: 500, paidAmount: 0 })]) // openBills
      .mockResolvedValueOnce([
        buildBill({ totalAmount: 500, paidAmount: 500 }),
      ]); // remainingBills（抵扣后已结清）

    const result = await service.settle('l1', { operatorId: 'u1' }, manager);

    expect(result.unpaidBeforeAmount).toBe(500);
    expect(result.deductedAmount).toBe(500);
    expect(result.refundedAmount).toBe(1500);
    expect(result.outstandingAmount).toBe(0);
    expect(result.settlementBillIds).toEqual([]);
  });

  it('倒欠：押金不足抵扣，差额转尾账 outstanding', async () => {
    const deposit = buildDeposit({ paidAmount: 500 });
    depositService.findByLeaseId
      .mockResolvedValueOnce([deposit])
      .mockResolvedValueOnce([deposit])
      .mockResolvedValueOnce([
        buildDeposit({ paidAmount: 500, deductedAmount: 500 }),
      ]);
    billsRepo.find
      .mockResolvedValueOnce([buildBill({ totalAmount: 1500, paidAmount: 0 })])
      .mockResolvedValueOnce([
        buildBill({ totalAmount: 1500, paidAmount: 500 }),
      ]);

    const result = await service.settle('l1', { operatorId: 'u1' }, manager);

    expect(result.deductedAmount).toBe(500);
    expect(result.refundedAmount).toBe(0);
    expect(result.outstandingAmount).toBe(1000);
    expect(result.settlementBillIds).toEqual(['b1']);
  });

  it('无未结账单：押金全额退回', async () => {
    const deposit = buildDeposit({ paidAmount: 2000 });
    depositService.findByLeaseId
      .mockResolvedValueOnce([deposit])
      .mockResolvedValueOnce([deposit])
      .mockResolvedValueOnce([deposit]);
    billsRepo.find.mockResolvedValue([]);

    const result = await service.settle('l1', { operatorId: 'u1' }, manager);

    expect(result.deductedAmount).toBe(0);
    expect(result.refundedAmount).toBe(2000);
    expect(result.outstandingAmount).toBe(0);
  });

  it('押金账单（DEPOSIT 来源）不参与抵扣', async () => {
    const deposit = buildDeposit({ paidAmount: 2000 });
    depositService.findByLeaseId
      .mockResolvedValueOnce([deposit])
      .mockResolvedValueOnce([deposit])
      .mockResolvedValueOnce([deposit]);
    billsRepo.find.mockResolvedValue([
      buildBill({
        source: BillSource.DEPOSIT,
        status: BillStatus.UNPAID,
        totalAmount: 2000,
      }),
    ]);

    const result = await service.settle('l1', { operatorId: 'u1' }, manager);

    expect(result.deductedAmount).toBe(0);
    expect(result.refundedAmount).toBe(2000);
  });
});
