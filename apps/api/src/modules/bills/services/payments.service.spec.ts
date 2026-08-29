import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { DepositStatus } from '../../leases/entities/deposit.entity';
import { DepositService } from '../../leases/services/deposit.service';
import { LeaseQueryService } from '../../leases/services/lease-query.service';
import { Bill, BillStatus } from '../entities/bill.entity';
import { BillItem } from '../entities/bill-item.entity';
import { Payment } from '../entities/payment.entity';
import { PaymentMethod } from '../entities/payment-method.enum';
import { assertBillPaymentAllowed, PaymentsService } from './payments.service';
import { OutboxPublisher } from '../../events/outbox-publisher.service';

type RepoMock = {
  find: jest.Mock;
  findOne: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
  update: jest.Mock;
  delete: jest.Mock;
};

const createRepoMock = (): RepoMock => ({
  find: jest.fn(),
  findOne: jest.fn(),
  create: jest.fn((data) => data),
  save: jest.fn((data) => Promise.resolve(data)),
  update: jest.fn(),
  delete: jest.fn(),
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

  it('待抄表账单暂不能收款', () => {
    expect(() =>
      assertBillPaymentAllowed({ ...bill, status: BillStatus.PENDING }, 1),
    ).toThrow(BadRequestException);
  });

  it('收款金额必须大于 0', () => {
    expect(() => assertBillPaymentAllowed(bill, 0)).toThrow(
      BadRequestException,
    );
    expect(() => assertBillPaymentAllowed(bill, -5)).toThrow(
      BadRequestException,
    );
  });

  it('减免金额必须在 0~10 元之间', () => {
    expect(() => assertBillPaymentAllowed(bill, 1000, 10.01)).toThrow(
      BadRequestException,
    );
    expect(() => assertBillPaymentAllowed(bill, 1000, -0.1)).toThrow(
      BadRequestException,
    );
  });

  it('收款加减免不能超过剩余应收', () => {
    expect(() =>
      assertBillPaymentAllowed({ ...bill, paidAmount: 400 }, 601),
    ).toThrow(BadRequestException);
    expect(() =>
      assertBillPaymentAllowed({ ...bill, paidAmount: 400 }, 599, 2),
    ).toThrow(BadRequestException);
  });

  it('部分收款（无减免）允许', () => {
    expect(() => assertBillPaymentAllowed(bill, 500)).not.toThrow();
  });

  it('部分收款（含减免）允许，不要求结清尾差', () => {
    expect(() => assertBillPaymentAllowed(bill, 500, 0.5)).not.toThrow();
    expect(() => assertBillPaymentAllowed(bill, 100, 5)).not.toThrow();
  });
});

describe('PaymentsService', () => {
  let service: PaymentsService;
  let billsRepo: RepoMock;
  let billItemsRepo: RepoMock;
  let paymentsRepo: RepoMock;
  let leaseQueryService: { findById: jest.Mock };
  let depositService: {
    findByBillId: jest.Mock;
    syncChargeFromBill: jest.Mock;
  };

  beforeEach(async () => {
    billsRepo = createRepoMock();
    billItemsRepo = createRepoMock();
    paymentsRepo = createRepoMock();
    leaseQueryService = { findById: jest.fn() };
    depositService = { findByBillId: jest.fn(), syncChargeFromBill: jest.fn() };

    const repoMap = new Map<unknown, RepoMock>([
      [Bill, billsRepo],
      [BillItem, billItemsRepo],
      [Payment, paymentsRepo],
    ]);
    const dataSource = {
      getRepository: jest.fn((entity) => repoMap.get(entity)),
      transaction: jest.fn((cb: (manager: unknown) => unknown) =>
        cb({ getRepository: (entity: unknown) => repoMap.get(entity) }),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaymentsService,
        { provide: DataSource, useValue: dataSource },
        { provide: LeaseQueryService, useValue: leaseQueryService },
        { provide: DepositService, useValue: depositService },
        { provide: OutboxPublisher, useValue: { record: jest.fn() } },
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
      depositService.findByBillId.mockResolvedValue(null);
      await service.refreshBillTotals('b1');
      expect(billsRepo.update).toHaveBeenCalledWith('b1', {
        totalAmount: 1050,
        paidAmount: 400,
        status: BillStatus.UNPAID,
      });
    });

    it('收齐（含减免）后置为 PAID', async () => {
      billsRepo.findOne.mockResolvedValue({
        id: 'b1',
        status: BillStatus.UNPAID,
        items: [{ amount: 1000 }],
        payments: [{ amount: 999.5, discountAmount: 0.5 }],
      });
      depositService.findByBillId.mockResolvedValue(null);
      await service.refreshBillTotals('b1');
      expect(billsRepo.update).toHaveBeenCalledWith('b1', {
        totalAmount: 1000,
        paidAmount: 1000,
        status: BillStatus.PAID,
      });
    });

    it('VOID / PENDING 状态保持不变', async () => {
      billsRepo.findOne.mockResolvedValue({
        id: 'b1',
        status: BillStatus.PENDING,
        items: [{ amount: 100 }],
        payments: [{ amount: 100, discountAmount: 0 }],
      });
      depositService.findByBillId.mockResolvedValue(null);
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
      depositService.findByBillId.mockResolvedValue({
        id: 'd1',
        billId: 'b1',
        amount: 1000,
        paidAmount: 0,
        status: DepositStatus.UNPAID,
      });
      await service.refreshBillTotals('b1');
      expect(depositService.syncChargeFromBill).toHaveBeenCalledWith(
        'd1',
        1000,
        undefined,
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
      depositService.findByBillId.mockResolvedValue({
        id: 'd1',
        billId: 'b1',
        amount: 1000,
        status: DepositStatus.REFUNDED,
      });
      await service.refreshBillTotals('b1');
      expect(depositService.syncChargeFromBill).not.toHaveBeenCalled();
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

    it('PENDING 账单拒绝收款', async () => {
      billsRepo.findOne.mockResolvedValue({
        id: 'b1',
        status: BillStatus.PENDING,
        totalAmount: 1000,
        paidAmount: 0,
      });
      await expect(
        service.recordBillPayment('b1', 'u1', input),
      ).rejects.toThrow(BadRequestException);
    });

    it('创建收款记录并刷新账单总额', async () => {
      billsRepo.findOne
        .mockResolvedValueOnce({
          id: 'b1',
          status: BillStatus.UNPAID,
          totalAmount: 1000,
          paidAmount: 0,
        })
        .mockResolvedValue({
          id: 'b1',
          status: BillStatus.UNPAID,
          items: [{ amount: 1000 }],
          payments: [{ amount: 500, discountAmount: 0 }],
        });
      depositService.findByBillId.mockResolvedValue(null);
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
      billsRepo.findOne
        .mockResolvedValueOnce({
          id: 'b1',
          status: BillStatus.UNPAID,
          totalAmount: 1000,
          paidAmount: 0,
        })
        .mockResolvedValue({
          id: 'b1',
          status: BillStatus.UNPAID,
          items: [{ amount: 1000 }],
          payments: [{ amount: 999.5, discountAmount: 0.5 }],
        });
      depositService.findByBillId.mockResolvedValue(null);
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
      paymentsRepo.save.mockImplementation((data) => {
        const entry = {
          amount: data.amount,
          discountAmount: data.discountAmount,
        };
        paymentsByBill[data.billId] = [
          ...(paymentsByBill[data.billId] ?? []),
          entry,
        ];
        return Promise.resolve({ id: `p${data.billId}`, ...data });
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
      depositService.findByBillId.mockResolvedValue(null);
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

    it('收款加减免超过租约剩余应收时拒绝', async () => {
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
      await expect(
        service.recordLeasePayment('l1', 'u1', {
          amount: 1001,
          method: PaymentMethod.CASH,
        }),
      ).rejects.toThrow(BadRequestException);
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
      expect(payments).toHaveLength(2);
      expect(payments[0]).toEqual(
        expect.objectContaining({ billId: 'b1', amount: 600 }),
      );
      expect(payments[1]).toEqual(
        expect.objectContaining({ billId: 'b2', amount: 200 }),
      );
      // b1 收齐 → PAID；b2 部分 → UNPAID
      expect(billsRepo.update).toHaveBeenCalledWith(
        'b1',
        expect.objectContaining({ status: BillStatus.PAID }),
      );
      expect(billsRepo.update).toHaveBeenCalledWith(
        'b2',
        expect.objectContaining({ status: BillStatus.UNPAID }),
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
      depositService.findByBillId.mockImplementation((billId) =>
        Promise.resolve(
          billId === 'b1'
            ? {
                id: 'd1',
                billId: 'b1',
                amount: 1000,
                paidAmount: 0,
                status: DepositStatus.UNPAID,
              }
            : null,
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
      );
    });
  });
});
