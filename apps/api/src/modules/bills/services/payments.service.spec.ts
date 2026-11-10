import { BillRefund } from '../entities/bill-refund.entity';
import { BillAudit } from '../entities/bill-audit.entity';
import { Deposit } from '../../leases/entities/deposit.entity';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { DepositStatus } from '../../leases/entities/deposit.entity';
import { Lease } from '../../leases/entities/lease.entity';
import {
  DepositService,
  LeaseLifecycleService,
  LeaseQueryService,
} from '../../leases';
import { Bill, BillSource, BillStatus } from '../entities/bill.entity';
import { BillCategory, BillItem } from '../entities/bill-item.entity';
import { Payment } from '../entities/payment.entity';
import { PaymentAllocation } from '../entities/payment-allocation.entity';
import { PaymentRefund } from '../entities/payment-refund.entity';
import { PaymentMethod } from '../entities/payment-method.enum';
import {
  assertBillPaymentAllowed,
  assertPaymentReversible,
  PaymentsService,
} from './payments.service';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { DomainEventType } from '../../events/domain-event';

type RepoMock = {
  find: jest.Mock;
  findOne: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
  update: jest.Mock;
  delete: jest.Mock;
  existsBy: jest.Mock;
};

const createRepoMock = (): RepoMock => ({
  find: jest.fn().mockResolvedValue([]),
  findOne: jest.fn(),
  create: jest.fn((data) => data),
  save: jest.fn((data) => Promise.resolve(data)),
  update: jest.fn(),
  delete: jest.fn(),
  existsBy: jest.fn().mockResolvedValue(false),
});

describe('assertBillPaymentAllowed', () => {
  const bill = { status: BillStatus.UNPAID, totalAmount: 1000, paidAmount: 0 };

  it('已结清或已作废的账单不能收款', () => {
    expect(() =>
      assertBillPaymentAllowed({ ...bill, status: BillStatus.PAID }, 1),
    ).toThrow(BadRequestException);
    expect(() =>
      assertBillPaymentAllowed({ ...bill, status: BillStatus.VOID }, 1),
    ).toThrow(BadRequestException);
  });

  it('待抄表账单允许收取已确认金额', () => {
    expect(() =>
      assertBillPaymentAllowed({ ...bill, status: BillStatus.PENDING }, 1),
    ).not.toThrow();
  });

  it('收款金额必须大于 0', () => {
    expect(() => assertBillPaymentAllowed(bill, 0)).toThrow(
      BadRequestException,
    );
    expect(() => assertBillPaymentAllowed(bill, -5)).toThrow(
      BadRequestException,
    );
  });

  it('减免金额不能为负，且可超过 10 元（以剩余应收为上限）', () => {
    expect(() => assertBillPaymentAllowed(bill, 900, 100)).not.toThrow();
    expect(() => assertBillPaymentAllowed(bill, 1000, -0.1)).toThrow(
      BadRequestException,
    );
  });

  it('多付实收允许进入未分配余额，但减免不能超过剩余应收', () => {
    expect(() =>
      assertBillPaymentAllowed({ ...bill, paidAmount: 400 }, 601),
    ).not.toThrow();
    expect(() =>
      assertBillPaymentAllowed({ ...bill, paidAmount: 400 }, 599, 2),
    ).not.toThrow();
    expect(() =>
      assertBillPaymentAllowed({ ...bill, paidAmount: 999.5 }, 1, 0.51),
    ).toThrow(BadRequestException);
  });

  it('部分收款（无减免）允许', () => {
    expect(() => assertBillPaymentAllowed(bill, 500)).not.toThrow();
  });

  it('部分收款（含减免）允许，不要求结清尾差', () => {
    expect(() => assertBillPaymentAllowed(bill, 500, 0.5)).not.toThrow();
    expect(() => assertBillPaymentAllowed(bill, 100, 5)).not.toThrow();
  });

  it('核销账单允许追缴与多付，多付部分不计入账单', () => {
    const writtenOff = {
      ...bill,
      status: BillStatus.WRITTEN_OFF,
      paidAmount: 400,
    };
    expect(() => assertBillPaymentAllowed(writtenOff, 600)).not.toThrow();
    expect(() => assertBillPaymentAllowed(writtenOff, 601)).not.toThrow();
    expect(() =>
      assertBillPaymentAllowed({ ...writtenOff, paidAmount: 1000 }, 1, 0.01),
    ).toThrow(BadRequestException);
  });

  it('退付单（负总额）不能收款，只能登记退付', () => {
    expect(() =>
      assertBillPaymentAllowed({ ...bill, totalAmount: -800 }, 1),
    ).toThrow('该账单为退付单，不能收款，请登记退付');
  });
});

describe('assertPaymentReversible', () => {
  const payment = { amount: 500, reversedAt: null };

  it('正向且未冲正的流水可冲正', () => {
    expect(() => assertPaymentReversible(payment)).not.toThrow();
  });

  it('退付与红冲等负向流水不可再冲正', () => {
    expect(() => assertPaymentReversible({ ...payment, amount: -500 })).toThrow(
      '仅正向收款流水可冲正，退付与冲正流水不可再冲正',
    );
  });

  it('已冲正的流水不可重复冲正', () => {
    expect(() =>
      assertPaymentReversible({ ...payment, reversedAt: new Date() }),
    ).toThrow('该收款流水已冲正，不能重复冲正');
  });
});

describe('PaymentsService', () => {
  let service: PaymentsService;
  let billsRepo: RepoMock;
  let billItemsRepo: RepoMock;
  let paymentsRepo: RepoMock;
  let allocationsRepo: RepoMock;
  let refundsRepo: RepoMock;
  let leaseQueryService: { findById: jest.Mock };
  let depositService: {
    listByBillId: jest.Mock;
    syncChargeFromBill: jest.Mock;
    assertReversibleByBill: jest.Mock;
  };
  let outbox: { record: jest.Mock };

  beforeEach(async () => {
    billsRepo = createRepoMock();
    billItemsRepo = createRepoMock();
    paymentsRepo = createRepoMock();
    allocationsRepo = createRepoMock();
    refundsRepo = createRepoMock();
    leaseQueryService = { findById: jest.fn() };
    depositService = {
      listByBillId: jest.fn().mockResolvedValue([]),
      syncChargeFromBill: jest.fn(),
      assertReversibleByBill: jest.fn(),
    };
    outbox = { record: jest.fn() };

    const repoMap = new Map<unknown, RepoMock>([
      [BillRefund, { ...createRepoMock(), findOneBy: jest.fn() } as RepoMock],
      [Deposit, createRepoMock()],
      [Lease, createRepoMock()],
      [Bill, billsRepo],
      [BillItem, billItemsRepo],
      [Payment, paymentsRepo],
      [PaymentAllocation, allocationsRepo],
      [PaymentRefund, refundsRepo],
      [BillAudit, createRepoMock()],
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
        PaymentsService,
        { provide: DataSource, useValue: dataSource },
        { provide: LeaseQueryService, useValue: leaseQueryService },
        { provide: DepositService, useValue: depositService },
        { provide: OutboxPublisher, useValue: outbox },
        {
          provide: LeaseLifecycleService,
          useValue: { activateAfterInitialPayment: jest.fn() },
        },
      ],
    }).compile();
    service = module.get(PaymentsService);
  });

  describe('refreshBillTotals', () => {
    it('回写总额与已收，未收齐为 UNPAID', async () => {
      billsRepo.findOne.mockResolvedValue({
        id: 'b1',
        status: BillStatus.UNPAID,
        items: [{ amount: 1000 }, { amount: 50 }],
        payments: [{ amount: 400, discountAmount: 0 }],
      });
      depositService.listByBillId.mockResolvedValue([]);
      await service.refreshBillTotals('b1');
      expect(billsRepo.update).toHaveBeenCalledWith('b1', {
        totalAmount: 1050,
        confirmedAmount: 1050,
        paidAmount: 400,
        status: BillStatus.PARTIAL,
      });
    });

    it('收齐（含减免）后置为 PAID', async () => {
      billsRepo.findOne.mockResolvedValue({
        id: 'b1',
        status: BillStatus.UNPAID,
        items: [{ amount: 1000 }],
        payments: [{ amount: 999.5, discountAmount: 0.5 }],
      });
      depositService.listByBillId.mockResolvedValue([]);
      await service.refreshBillTotals('b1');
      expect(billsRepo.update).toHaveBeenCalledWith('b1', {
        totalAmount: 1000,
        confirmedAmount: 1000,
        paidAmount: 1000,
        status: BillStatus.PAID,
      });
    });

    it('VOID / PENDING 状态保持不变', async () => {
      billsRepo.findOne.mockResolvedValue({
        id: 'b1',
        status: BillStatus.PENDING,
        items: [
          { amount: 100 },
          { amount: 0, confirmation: 'MISSING_READING' },
        ],
        payments: [{ amount: 100, discountAmount: 0 }],
      });
      depositService.listByBillId.mockResolvedValue([]);
      await service.refreshBillTotals('b1');
      expect(billsRepo.update).toHaveBeenCalledWith(
        'b1',
        expect.objectContaining({ status: BillStatus.PENDING }),
      );
    });

    it('联动更新关联押金的已付金额与状态', async () => {
      billsRepo.findOne.mockResolvedValue({
        id: 'b1',
        status: BillStatus.UNPAID,
        items: [{ amount: 1000 }],
        payments: [{ amount: 1000, discountAmount: 0 }],
      });
      depositService.listByBillId.mockResolvedValue([
        {
          id: 'd1',
          billId: 'b1',
          amount: 1000,
          paidAmount: 0,
          status: DepositStatus.UNPAID,
        },
      ]);
      await service.refreshBillTotals('b1');
      expect(depositService.syncChargeFromBill).toHaveBeenCalledWith(
        'd1',
        1000,
        expect.anything(),
        null,
        null,
      );
    });

    it('首期账单多押金按条目顺序分摊实收（非押金条目优先）', async () => {
      billsRepo.findOne.mockResolvedValue({
        id: 'b1',
        status: BillStatus.UNPAID,
        openingPaidAmount: 0,
        items: [
          { id: 'i-rent', category: 'RENT', amount: 3000 },
          { id: 'i-room', category: 'DEPOSIT', amount: 1000 },
          { id: 'i-key', category: 'DEPOSIT', amount: 200 },
        ],
        payments: [{ amount: 3200, discountAmount: 0 }],
      });
      depositService.listByBillId.mockResolvedValue([
        {
          id: 'd-room',
          itemId: 'i-room',
          amount: 1000,
          status: DepositStatus.UNPAID,
        },
        {
          id: 'd-key',
          itemId: 'i-key',
          amount: 200,
          status: DepositStatus.UNPAID,
        },
      ]);
      await service.refreshBillTotals('b1');
      // 实收 3200 − 非押金条目 3000 = 押金池 200：房间押金 200、钥匙押金 0
      expect(depositService.syncChargeFromBill).toHaveBeenCalledWith(
        'd-room',
        200,
        expect.anything(),
        null,
        null,
      );
      expect(depositService.syncChargeFromBill).toHaveBeenCalledWith(
        'd-key',
        0,
        expect.anything(),
        null,
        null,
      );
    });

    it('独立押金账单的减免只结清账单，不生成押金 CHARGE', async () => {
      billsRepo.findOne.mockResolvedValue({
        id: 'b1',
        status: BillStatus.UNPAID,
        openingPaidAmount: 0,
        items: [{ id: 'i-room', category: BillCategory.DEPOSIT, amount: 1000 }],
        payments: [{ amount: 900, discountAmount: 100 }],
      });
      depositService.listByBillId.mockResolvedValue([
        {
          id: 'd-room',
          itemId: 'i-room',
          amount: 1000,
          status: DepositStatus.PARTIAL,
        },
      ]);

      await service.refreshBillTotals('b1');

      expect(billsRepo.update).toHaveBeenCalledWith('b1', {
        totalAmount: 1000,
        confirmedAmount: 1000,
        paidAmount: 1000,
        status: BillStatus.PAID,
      });
      expect(depositService.syncChargeFromBill).toHaveBeenCalledWith(
        'd-room',
        900,
        expect.anything(),
        null,
        null,
      );
    });

    it('合并账单的减免只结清账单，押金仍按真实现金分摊', async () => {
      billsRepo.findOne.mockResolvedValue({
        id: 'b1',
        status: BillStatus.UNPAID,
        openingPaidAmount: 0,
        items: [
          { id: 'i-rent', category: BillCategory.RENT, amount: 1000 },
          { id: 'i-room', category: BillCategory.DEPOSIT, amount: 1000 },
        ],
        payments: [{ amount: 1500, discountAmount: 500 }],
      });
      depositService.listByBillId.mockResolvedValue([
        {
          id: 'd-room',
          itemId: 'i-room',
          amount: 1000,
          status: DepositStatus.PARTIAL,
        },
      ]);

      await service.refreshBillTotals('b1');

      expect(billsRepo.update).toHaveBeenCalledWith('b1', {
        totalAmount: 2000,
        confirmedAmount: 2000,
        paidAmount: 2000,
        status: BillStatus.PAID,
      });
      expect(depositService.syncChargeFromBill).toHaveBeenCalledWith(
        'd-room',
        500,
        expect.anything(),
        null,
        null,
      );
    });

    it('已退租/已抵扣的押金不被联动修改', async () => {
      billsRepo.findOne.mockResolvedValue({
        id: 'b1',
        status: BillStatus.UNPAID,
        items: [{ amount: 1000 }],
        payments: [],
      });
      depositService.listByBillId.mockResolvedValue([
        {
          id: 'd1',
          billId: 'b1',
          amount: 1000,
          status: DepositStatus.REFUNDED,
        },
      ]);
      await service.refreshBillTotals('b1');
      expect(depositService.syncChargeFromBill).not.toHaveBeenCalled();
    });

    it('负总额退付单：未退付为 UNPAID，退付满额后为 PAID', async () => {
      depositService.listByBillId.mockResolvedValue([]);
      billsRepo.findOne.mockResolvedValueOnce({
        id: 'b1',
        status: BillStatus.UNPAID,
        items: [{ amount: -1000 }, { amount: 200 }],
        payments: [],
      });
      await service.refreshBillTotals('b1');
      expect(billsRepo.update).toHaveBeenCalledWith('b1', {
        totalAmount: -800,
        confirmedAmount: -800,
        paidAmount: 0,
        status: BillStatus.UNPAID,
      });

      billsRepo.findOne.mockResolvedValueOnce({
        id: 'b1',
        status: BillStatus.UNPAID,
        items: [{ amount: -800 }],
        payments: [{ amount: -800, discountAmount: 0 }],
      });
      await service.refreshBillTotals('b1');
      expect(billsRepo.update).toHaveBeenCalledWith('b1', {
        totalAmount: -800,
        confirmedAmount: -800,
        paidAmount: -800,
        status: BillStatus.PAID,
      });
    });

    it('零总额账单自动结清', async () => {
      billsRepo.findOne.mockResolvedValue({
        id: 'b1',
        status: BillStatus.UNPAID,
        items: [{ amount: -1000 }, { amount: 1000 }],
        payments: [],
      });
      depositService.listByBillId.mockResolvedValue([]);
      await service.refreshBillTotals('b1');
      expect(billsRepo.update).toHaveBeenCalledWith('b1', {
        totalAmount: 0,
        confirmedAmount: 0,
        paidAmount: 0,
        status: BillStatus.PAID,
      });
    });
  });

  describe('recordBillPayment', () => {
    const input = {
      amount: 500,
      method: PaymentMethod.CASH,
      note: '备注',
    };

    it('账单不存在时抛出 404', async () => {
      billsRepo.findOne.mockResolvedValue(null);
      await expect(
        service.recordBillPayment('b9', 'u1', input),
      ).rejects.toThrow(NotFoundException);
    });

    it('PENDING 账单的减免不能超过已确认余额', async () => {
      billsRepo.findOne.mockResolvedValue({
        id: 'b1',
        status: BillStatus.PENDING,
        confirmedAmount: 0,
        totalAmount: 1000,
        paidAmount: 0,
      });
      await expect(
        service.recordBillPayment('b1', 'u1', {
          ...input,
          discountAmount: 0.01,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('创建收款记录并刷新账单总额', async () => {
      const billStub = {
        id: 'b1',
        status: BillStatus.UNPAID,
        totalAmount: 1000,
        paidAmount: 0,
      };
      billsRepo.findOne
        // 第一次为锁行查询，第二次为带租约关系的加载
        .mockResolvedValueOnce(billStub)
        .mockResolvedValueOnce(billStub)
        .mockResolvedValue({
          id: 'b1',
          status: BillStatus.UNPAID,
          items: [{ amount: 1000 }],
          payments: [{ amount: 500, discountAmount: 0 }],
        });
      depositService.listByBillId.mockResolvedValue([]);
      const payment = await service.recordBillPayment('b1', 'u1', {
        ...input,
        paidAt: '2025-02-01T10:00:00Z',
      });
      expect(paymentsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          billId: 'b1',
          recordedById: 'u1',
          amount: 500,
          discountAmount: 0,
          method: PaymentMethod.CASH,
          paidAt: new Date('2025-02-01T10:00:00Z'),
        }),
      );
      expect(payment).toEqual(expect.objectContaining({ billId: 'b1' }));
      expect(billsRepo.update).toHaveBeenCalledWith(
        'b1',
        expect.objectContaining({ paidAmount: 500 }),
      );
    });

    it('减免结清尾差后账单为 PAID', async () => {
      const billStub = {
        id: 'b1',
        status: BillStatus.UNPAID,
        totalAmount: 1000,
        paidAmount: 0,
      };
      billsRepo.findOne
        // 第一次为锁行查询，第二次为带租约关系的加载
        .mockResolvedValueOnce(billStub)
        .mockResolvedValueOnce(billStub)
        .mockResolvedValue({
          id: 'b1',
          status: BillStatus.UNPAID,
          items: [{ amount: 1000 }],
          payments: [{ amount: 999.5, discountAmount: 0.5 }],
        });
      depositService.listByBillId.mockResolvedValue([]);
      await service.recordBillPayment('b1', 'u1', {
        amount: 999.5,
        discountAmount: 0.5,
        method: PaymentMethod.WECHAT,
      });
      expect(billsRepo.update).toHaveBeenCalledWith(
        'b1',
        expect.objectContaining({ status: BillStatus.PAID }),
      );
    });
  });

  describe('recordRefund', () => {
    const input = { amount: 500, method: PaymentMethod.BANK_TRANSFER };
    const settlementBill = {
      id: 'b1',
      source: BillSource.SETTLEMENT,
      status: BillStatus.UNPAID,
      totalAmount: -800,
      paidAmount: 0,
    };

    it('账单不存在时抛出 404', async () => {
      billsRepo.findOne.mockResolvedValue(null);
      await expect(service.recordRefund('b9', 'u1', input)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('非结算账单、正净额账单与 DEPOSIT_DEDUCT 方式均拒绝', async () => {
      billsRepo.findOne.mockResolvedValue({
        ...settlementBill,
        source: BillSource.PERIODIC,
      });
      await expect(service.recordRefund('b1', 'u1', input)).rejects.toThrow(
        BadRequestException,
      );
      billsRepo.findOne.mockResolvedValue({
        ...settlementBill,
        totalAmount: 100,
      });
      await expect(service.recordRefund('b1', 'u1', input)).rejects.toThrow(
        BadRequestException,
      );
      billsRepo.findOne.mockResolvedValue(settlementBill);
      await expect(
        service.recordRefund('b1', 'u1', {
          amount: 100,
          method: PaymentMethod.DEPOSIT_DEDUCT,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('已作废/已核销账单拒绝登记退付', async () => {
      billsRepo.findOne.mockResolvedValue({
        ...settlementBill,
        status: BillStatus.VOID,
      });
      await expect(service.recordRefund('b1', 'u1', input)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('登记负金额退付流水，退付满额后账单结清', async () => {
      billsRepo.findOne
        .mockResolvedValueOnce(settlementBill)
        .mockResolvedValueOnce(settlementBill)
        .mockResolvedValue({
          id: 'b1',
          status: BillStatus.UNPAID,
          items: [{ amount: -800 }],
          payments: [{ amount: -800, discountAmount: 0 }],
        });
      depositService.listByBillId.mockResolvedValue([]);

      await service.recordRefund('b1', 'u1', { ...input, amount: 800 });

      expect(paymentsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          billId: 'b1',
          amount: -800,
          discountAmount: 0,
          method: PaymentMethod.BANK_TRANSFER,
        }),
      );
      expect(billsRepo.update).toHaveBeenCalledWith(
        'b1',
        expect.objectContaining({
          paidAmount: -800,
          status: BillStatus.PAID,
        }),
      );
    });

    it('退付额随已登记流水递减，超额拒绝', async () => {
      billsRepo.findOne.mockResolvedValue({
        ...settlementBill,
        paidAmount: -500,
      });
      await expect(
        service.recordRefund('b1', 'u1', { ...input, amount: 301 }),
      ).rejects.toThrow('退付金额不能超过可退付金额 ¥300.00');
      await expect(
        service.recordRefund('b1', 'u1', { ...input, amount: 0 }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('recordLeasePayment', () => {
    const lease = { id: 'l1' };
    /** 账单库：find 返回未结清列表，findOne 按 id 返回含 items/payments 的快照 */
    const setupBills = (
      bills: Array<{
        id: string;
        totalAmount: number;
        paidAmount: number;
        status: BillStatus;
        billingDate: Date;
      }>,
    ) => {
      const paymentsByBill: Record<
        string,
        Array<{ amount: number; discountAmount: number }>
      > = {};
      paymentsRepo.save.mockImplementation((data) =>
        Promise.resolve({ id: 'p1', ...data }),
      );
      allocationsRepo.save.mockImplementation((data) => {
        const entry = {
          amount: data.amount,
          discountAmount: data.discountAmount,
        };
        paymentsByBill[data.billId] = [
          ...(paymentsByBill[data.billId] ?? []),
          entry,
        ];
        return Promise.resolve({ id: `a${data.billId}`, ...data });
      });
      billsRepo.find.mockResolvedValue(bills);
      billsRepo.findOne.mockImplementation(({ where }) => {
        const bill = bills.find((b) => b.id === where.id);
        if (!bill) return Promise.resolve(null);
        return Promise.resolve({
          ...bill,
          items: [{ amount: bill.totalAmount }],
          payments: [
            ...(bill.paidAmount > 0
              ? [{ amount: bill.paidAmount, discountAmount: 0 }]
              : []),
            ...(paymentsByBill[bill.id] ?? []),
          ],
        });
      });
      depositService.listByBillId.mockResolvedValue([]);
    };

    it('租约不存在时抛出 404', async () => {
      leaseQueryService.findById.mockResolvedValue(null);
      await expect(
        service.recordLeasePayment('l9', 'u1', {
          amount: 100,
          method: PaymentMethod.CASH,
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('同一 requestId 重放整个收款组，不重新分摊或新增流水', async () => {
      leaseQueryService.findById.mockResolvedValue(lease);
      const previous = [
        {
          id: 'p1',
          billId: 'b1',
          bill: { leaseId: 'l1' },
          amount: 600,
          discountAmount: 0,
          method: PaymentMethod.CASH,
          note: null,
          paidAt: new Date(),
        },
        {
          id: 'p2',
          billId: 'b2',
          bill: { leaseId: 'l1' },
          amount: 200,
          discountAmount: 0,
          method: PaymentMethod.CASH,
          note: null,
          paidAt: new Date(),
        },
      ];
      paymentsRepo.find.mockResolvedValue(previous);

      const result = await service.recordLeasePayment('l1', 'u1', {
        requestId: 'request-1',
        amount: 800,
        method: PaymentMethod.CASH,
      });

      expect(result).toEqual(previous);
      expect(billsRepo.find).not.toHaveBeenCalled();
      expect(paymentsRepo.save).not.toHaveBeenCalled();
    });

    it('同一 requestId 更改合同级收款金额时返回 409', async () => {
      leaseQueryService.findById.mockResolvedValue(lease);
      paymentsRepo.find.mockResolvedValue([
        {
          id: 'p1',
          billId: 'b1',
          bill: { leaseId: 'l1' },
          amount: 800,
          discountAmount: 0,
          method: PaymentMethod.CASH,
          note: null,
          paidAt: new Date(),
        },
      ]);

      await expect(
        service.recordLeasePayment('l1', 'u1', {
          requestId: 'request-1',
          amount: 900,
          method: PaymentMethod.CASH,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('第三方交易号重复回调直接返回原收款', async () => {
      leaseQueryService.findById.mockResolvedValue(lease);
      const existing = { id: 'p1', transactionId: 'txn-1', amount: 800 };
      paymentsRepo.findOne.mockResolvedValue(existing);
      const result = await service.recordLeasePayment('l1', 'u1', {
        requestId: 'request-1',
        transactionId: 'txn-1',
        amount: 800,
        method: PaymentMethod.WECHAT,
      });
      expect(result).toEqual([existing]);
      expect(paymentsRepo.save).not.toHaveBeenCalled();
      expect(allocationsRepo.save).not.toHaveBeenCalled();
      expect(billsRepo.find).not.toHaveBeenCalled();
    });

    it('多付部分进入未分配余额，不超过账单核销上限', async () => {
      leaseQueryService.findById.mockResolvedValue(lease);
      setupBills([
        {
          id: 'b1',
          totalAmount: 1000,
          paidAmount: 0,
          status: BillStatus.UNPAID,
          billingDate: new Date('2025-01-01T00:00:00Z'),
        },
      ]);
      const payments = await service.recordLeasePayment('l1', 'u1', {
        amount: 1001,
        method: PaymentMethod.CASH,
      });
      expect(payments).toHaveLength(1);
      expect(payments[0]).toEqual(
        expect.objectContaining({ amount: 1001, unallocatedAmount: 1 }),
      );
      expect(allocationsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ billId: 'b1', amount: 1000 }),
      );
      expect(billsRepo.update).toHaveBeenCalledWith(
        'b1',
        expect.objectContaining({ paidAmount: 1000, status: BillStatus.PAID }),
      );
    });

    it('按账期从旧到新分摊到各未结清账单', async () => {
      leaseQueryService.findById.mockResolvedValue(lease);
      setupBills([
        {
          id: 'b2',
          totalAmount: 1000,
          paidAmount: 0,
          status: BillStatus.UNPAID,
          billingDate: new Date('2025-02-01T00:00:00Z'),
        },
        {
          id: 'b1',
          totalAmount: 1000,
          paidAmount: 400,
          status: BillStatus.UNPAID,
          billingDate: new Date('2025-01-01T00:00:00Z'),
        },
      ]);
      // find 已按 billingDate 升序
      billsRepo.find.mockResolvedValue([
        {
          id: 'b1',
          totalAmount: 1000,
          paidAmount: 400,
          status: BillStatus.UNPAID,
          billingDate: new Date('2025-01-01T00:00:00Z'),
        },
        {
          id: 'b2',
          totalAmount: 1000,
          paidAmount: 0,
          status: BillStatus.UNPAID,
          billingDate: new Date('2025-02-01T00:00:00Z'),
        },
      ]);
      const payments = await service.recordLeasePayment('l1', 'u1', {
        amount: 800,
        method: PaymentMethod.ALIPAY,
      });
      expect(payments).toHaveLength(1);
      expect(payments[0]).toEqual(
        expect.objectContaining({
          billId: 'b1',
          amount: 800,
          unallocatedAmount: 0,
        }),
      );
      expect(allocationsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ billId: 'b1', amount: 600 }),
      );
      expect(allocationsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ billId: 'b2', amount: 200 }),
      );
      // b1 收齐 → PAID；b2 部分 → PARTIAL
      expect(billsRepo.update).toHaveBeenCalledWith(
        'b1',
        expect.objectContaining({ status: BillStatus.PAID }),
      );
      expect(billsRepo.update).toHaveBeenCalledWith(
        'b2',
        expect.objectContaining({ status: BillStatus.PARTIAL }),
      );
    });

    it('连续 PARTIAL 收款会继续分摊同一账单的剩余应收', async () => {
      leaseQueryService.findById.mockResolvedValue(lease);
      const bill = {
        id: 'b1',
        totalAmount: 1000,
        paidAmount: 0,
        status: BillStatus.UNPAID,
        billingDate: new Date('2025-01-01T00:00:00Z'),
      };
      const paymentFacts: Array<{ amount: number; discountAmount: number }> =
        [];
      let paymentSequence = 0;
      paymentsRepo.save.mockImplementation((data) =>
        Promise.resolve({ id: `p${++paymentSequence}`, ...data }),
      );
      allocationsRepo.save.mockImplementation((data) => {
        paymentFacts.push({
          amount: data.amount,
          discountAmount: data.discountAmount,
        });
        return Promise.resolve(data);
      });
      billsRepo.find.mockResolvedValue([bill]);
      billsRepo.findOne.mockImplementation(() =>
        Promise.resolve({
          ...bill,
          items: [{ amount: bill.totalAmount }],
          payments: paymentFacts,
        }),
      );
      billsRepo.update.mockImplementation((_id, data) => {
        Object.assign(bill, data);
        return Promise.resolve(undefined);
      });

      await service.recordLeasePayment('l1', 'u1', {
        requestId: 'partial-1',
        amount: 300,
        method: PaymentMethod.CASH,
      });
      expect(bill).toMatchObject({
        paidAmount: 300,
        status: BillStatus.PARTIAL,
      });

      await service.recordLeasePayment('l1', 'u1', {
        requestId: 'partial-2',
        amount: 300,
        method: PaymentMethod.CASH,
      });
      expect(bill).toMatchObject({
        paidAmount: 600,
        status: BillStatus.PARTIAL,
      });
      expect(allocationsRepo.save).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ billId: 'b1', amount: 300 }),
      );
      const statusFilter = billsRepo.find.mock.calls[1][0].where.status;
      expect(statusFilter.value).toEqual(
        expect.arrayContaining([BillStatus.PARTIAL]),
      );
    });

    it('减免分摊到最后一笔尾差', async () => {
      leaseQueryService.findById.mockResolvedValue(lease);
      setupBills([
        {
          id: 'b1',
          totalAmount: 1000,
          paidAmount: 0,
          status: BillStatus.UNPAID,
          billingDate: new Date('2025-01-01T00:00:00Z'),
        },
      ]);
      const payments = await service.recordLeasePayment('l1', 'u1', {
        amount: 999.5,
        discountAmount: 0.5,
        method: PaymentMethod.CASH,
      });
      expect(payments).toHaveLength(1);
      expect(payments[0]).toEqual(
        expect.objectContaining({
          billId: 'b1',
          amount: 999.5,
          discountAmount: 0.5,
        }),
      );
    });

    it('剩余应收为 0 但状态未结清的账单会被修正为 PAID', async () => {
      leaseQueryService.findById.mockResolvedValue(lease);
      setupBills([
        {
          id: 'b1',
          totalAmount: 1000,
          paidAmount: 1000,
          status: BillStatus.UNPAID,
          billingDate: new Date('2025-01-01T00:00:00Z'),
        },
        {
          id: 'b2',
          totalAmount: 500,
          paidAmount: 0,
          status: BillStatus.UNPAID,
          billingDate: new Date('2025-02-01T00:00:00Z'),
        },
      ]);
      await service.recordLeasePayment('l1', 'u1', {
        amount: 500,
        method: PaymentMethod.CASH,
      });
      expect(billsRepo.update).toHaveBeenCalledWith('b1', {
        totalAmount: 1000,
        confirmedAmount: 1000,
        paidAmount: 1000,
        status: BillStatus.PAID,
      });
    });

    it('分摊到押金账单时联动押金状态', async () => {
      leaseQueryService.findById.mockResolvedValue(lease);
      setupBills([
        {
          id: 'b1',
          totalAmount: 1000,
          paidAmount: 0,
          status: BillStatus.UNPAID,
          billingDate: new Date('2025-01-01T00:00:00Z'),
        },
      ]);
      depositService.listByBillId.mockImplementation((billId) =>
        Promise.resolve(
          billId === 'b1'
            ? [
                {
                  id: 'd1',
                  billId: 'b1',
                  amount: 1000,
                  paidAmount: 0,
                  status: DepositStatus.UNPAID,
                },
              ]
            : [],
        ),
      );
      await service.recordLeasePayment('l1', 'u1', {
        amount: 1000,
        method: PaymentMethod.CASH,
      });
      expect(depositService.syncChargeFromBill).toHaveBeenCalledWith(
        'd1',
        1000,
        expect.anything(),
        null,
        null,
      );
    });

    it('负总额的退付单不参与分摊，也不会被修正为 PAID', async () => {
      leaseQueryService.findById.mockResolvedValue(lease);
      setupBills([
        {
          id: 'b1',
          totalAmount: -800,
          paidAmount: 0,
          status: BillStatus.UNPAID,
          billingDate: new Date('2025-01-01T00:00:00Z'),
        },
        {
          id: 'b2',
          totalAmount: 500,
          paidAmount: 0,
          status: BillStatus.UNPAID,
          billingDate: new Date('2025-02-01T00:00:00Z'),
        },
      ]);
      const payments = await service.recordLeasePayment('l1', 'u1', {
        amount: 500,
        method: PaymentMethod.CASH,
      });
      expect(payments).toHaveLength(1);
      expect(payments[0]).toEqual(expect.objectContaining({ billId: 'b2' }));
      expect(billsRepo.update).not.toHaveBeenCalledWith(
        'b1',
        expect.anything(),
      );
    });
  });

  describe('recordPaymentRefund', () => {
    const original = {
      id: 'p1',
      leaseId: 'l1',
      amount: 120,
      unallocatedAmount: 20,
      reversedAt: null,
    };
    const input = { amount: 40, method: PaymentMethod.BANK_TRANSFER };

    beforeEach(() => {
      paymentsRepo.findOne.mockResolvedValue(original);
      allocationsRepo.find.mockResolvedValue([
        { paymentId: 'p1', billId: 'b1', amount: 100, discountAmount: 0 },
      ]);
      refundsRepo.find.mockResolvedValue([]);
      refundsRepo.save.mockImplementation((data) =>
        Promise.resolve({ id: 'r1', ...data }),
      );
      billsRepo.findOne.mockResolvedValue({
        id: 'b1',
        status: BillStatus.PAID,
        items: [{ amount: 100 }],
        payments: [{ amount: 80, discountAmount: 0 }],
      });
    });

    it('优先退未分配余额，其余以负向核销回滚账单', async () => {
      const refund = await service.recordPaymentRefund('p1', 'u1', input);
      expect(refund).toEqual(
        expect.objectContaining({ id: 'r1', paymentId: 'p1', amount: 40 }),
      );
      expect(allocationsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          paymentId: 'p1',
          billId: 'b1',
          refundId: 'r1',
          amount: -20,
        }),
      );
      expect(paymentsRepo.update).toHaveBeenCalledWith('p1', {
        unallocatedAmount: 0,
      });
      expect(original.amount).toBe(120);
      expect(billsRepo.update).toHaveBeenCalledWith(
        'b1',
        expect.objectContaining({ paidAmount: 80 }),
      );
    });

    it('只退未分配余额也在写退款前检查原收款涉及的全部账单', async () => {
      allocationsRepo.find.mockResolvedValue([
        { paymentId: 'p1', billId: 'b1', amount: 60, discountAmount: 0 },
        { paymentId: 'p1', billId: 'b2', amount: 40, discountAmount: 0 },
      ]);

      await service.recordPaymentRefund('p1', 'u1', {
        ...input,
        amount: 20,
      });

      expect(depositService.assertReversibleByBill).toHaveBeenCalledTimes(2);
      expect(depositService.assertReversibleByBill).toHaveBeenCalledWith(
        'b1',
        expect.anything(),
      );
      expect(depositService.assertReversibleByBill).toHaveBeenCalledWith(
        'b2',
        expect.anything(),
      );
      expect(
        depositService.assertReversibleByBill.mock.invocationCallOrder[1],
      ).toBeLessThan(refundsRepo.save.mock.invocationCallOrder[0]);
      expect(allocationsRepo.save).not.toHaveBeenCalled();
    });

    it('关联押金已处置时拒绝退款且不写退款或负向核销', async () => {
      depositService.assertReversibleByBill.mockRejectedValue(
        new BadRequestException('押金已退付、扣减或结转'),
      );

      await expect(
        service.recordPaymentRefund('p1', 'u1', input),
      ).rejects.toThrow(BadRequestException);
      expect(refundsRepo.save).not.toHaveBeenCalled();
      expect(allocationsRepo.save).not.toHaveBeenCalled();
      expect(paymentsRepo.update).not.toHaveBeenCalled();
    });

    it('累计退款不能超过原实收', async () => {
      await expect(
        service.recordPaymentRefund('p1', 'u1', {
          ...input,
          amount: 120.01,
        }),
      ).rejects.toThrow('退款金额不能超过可退金额 ¥120.00');
      expect(refundsRepo.save).not.toHaveBeenCalled();
    });

    it('同一退款请求重放原记录，不重复退款或核销', async () => {
      const existing = {
        id: 'r1',
        paymentId: 'p1',
        requestId: 'request-1',
        amount: 40,
        method: PaymentMethod.BANK_TRANSFER,
      };
      refundsRepo.findOne.mockResolvedValue(existing);
      const result = await service.recordPaymentRefund('p1', 'u1', {
        ...input,
        requestId: 'request-1',
      });
      expect(result).toBe(existing);
      expect(refundsRepo.save).not.toHaveBeenCalled();
      expect(allocationsRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('reversePayment', () => {
    const original = {
      id: 'p1',
      billId: 'b1',
      leaseId: 'l1',
      amount: 500,
      discountAmount: 2,
      unallocatedAmount: 0,
      method: PaymentMethod.WECHAT,
      paidAt: new Date('2026-01-01T00:00:00Z'),
      reversalOfId: null,
      reversedAt: null,
      reversedById: null,
    };

    beforeEach(() => {
      paymentsRepo.findOne.mockResolvedValue(original);
      allocationsRepo.find.mockResolvedValue([
        { paymentId: 'p1', billId: 'b1', amount: 500, discountAmount: 2 },
      ]);
      billsRepo.findOne.mockResolvedValue({
        id: 'b1',
        status: BillStatus.PAID,
        items: [{ amount: 1000 }],
        payments: [
          { amount: 1000, discountAmount: 0 },
          { amount: -1000, discountAmount: 0 },
        ],
      });
      depositService.listByBillId.mockResolvedValue([]);
    });

    it('生成等额负向红冲流水，并在原流水上留痕', async () => {
      const reversal = await service.reversePayment('p1', 'u1', '金额记错');
      expect(paymentsRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          billId: 'b1',
          recordedById: 'u1',
          amount: -500,
          discountAmount: -2,
          method: PaymentMethod.WECHAT,
          reversalOfId: 'p1',
          note: '收款冲正：金额记错',
        }),
      );
      expect(paymentsRepo.update).toHaveBeenCalledWith('p1', {
        reversedAt: expect.any(Date),
        reversedById: 'u1',
      });
      expect(reversal).toEqual(expect.objectContaining({ billId: 'b1' }));
    });

    it('回写账单已收与状态，并落 payment.reversed 事件', async () => {
      await service.reversePayment('p1', 'u1', '金额记错');
      expect(billsRepo.update).toHaveBeenCalledWith('b1', {
        totalAmount: 1000,
        confirmedAmount: 1000,
        paidAmount: 0,
        status: BillStatus.UNPAID,
      });
      expect(outbox.record).toHaveBeenCalledWith(
        expect.objectContaining({ eventType: DomainEventType.PaymentReversed }),
        expect.anything(),
      );
    });

    it('已冲正的流水不能重复冲正', async () => {
      paymentsRepo.findOne.mockResolvedValue({
        ...original,
        reversedAt: new Date(),
      });
      await expect(
        service.reversePayment('p1', 'u1', '重复冲正'),
      ).rejects.toThrow('该收款流水已冲正，不能重复冲正');
      expect(paymentsRepo.save).not.toHaveBeenCalled();
    });

    it('退付（负向）流水不可冲正', async () => {
      paymentsRepo.findOne.mockResolvedValue({ ...original, amount: -500 });
      await expect(
        service.reversePayment('p1', 'u1', '冲正退付'),
      ).rejects.toThrow('仅正向收款流水可冲正，退付与冲正流水不可再冲正');
    });

    it('流水不存在时抛出 404', async () => {
      paymentsRepo.findOne.mockResolvedValue(null);
      await expect(
        service.reversePayment('p1', 'u1', '不存在'),
      ).rejects.toThrow(NotFoundException);
    });

    it('关联押金已处置时拒绝冲正且不写红冲流水', async () => {
      depositService.assertReversibleByBill.mockRejectedValue(
        new BadRequestException('押金已退付、扣减或结转'),
      );

      await expect(
        service.reversePayment('p1', 'u1', '已处置后冲正'),
      ).rejects.toThrow(BadRequestException);
      expect(paymentsRepo.save).not.toHaveBeenCalled();
      expect(allocationsRepo.save).not.toHaveBeenCalled();
    });

    it('已退款的收款不能直接冲正', async () => {
      refundsRepo.existsBy.mockResolvedValue(true);
      await expect(
        service.reversePayment('p1', 'u1', '重复退款'),
      ).rejects.toThrow('该收款已登记实际退款，请先处理退款记录');
      expect(paymentsRepo.save).not.toHaveBeenCalled();
    });
  });
});
