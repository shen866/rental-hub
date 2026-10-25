import { DataSource } from 'typeorm';
import { MeterType } from '../../apartments/entities/meter.entity';
import { MetersService } from '../../apartments';
import {
  MasterLeaseLifecycleService,
  MasterLeaseQueryService,
} from '../../master-leases';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';
import { MeterReading } from '../../bills/entities/meter-reading.entity';
import {
  MasterLeaseStatus,
  UtilityBillingMode,
} from '../../master-leases/entities/master-lease.entity';
import { RentCycle } from '../../leases/entities/lease.entity';
import { Disbursement } from '../entities/disbursement.entity';
import { ExpenseAudit } from '../entities/expense-audit.entity';
import { ExpenseCategory, ExpenseItem } from '../entities/expense-item.entity';
import {
  Expense,
  ExpenseBillKind,
  ExpenseSource,
  ExpenseStatus,
} from '../entities/expense.entity';
import { ExpenseEngineService } from './expense-engine.service';
import { ExpensePaymentsService } from './expense-payments.service';

const utc = (value: string) => new Date(`${value}T00:00:00Z`);

/** 独立验证更正后的应付差额，不依赖付款服务的状态机实现。 */
describe('ExpenseEngineService reading correction recovery', () => {
  const runCorrection = async (paidAmount: number) => {
    const masterLease = {
      id: 'ml1',
      apartmentId: 'a1',
      rentCycle: RentCycle.MONTHLY,
      waterUnitPrice: 4,
      powerUnitPrice: 0.8,
      utilityBillingMode: UtilityBillingMode.METERED,
      status: MasterLeaseStatus.ACTIVE,
    };
    const oldItems = [
      {
        id: 'water',
        category: ExpenseCategory.UTILITY,
        name: '水费',
        amount: 80,
      },
      {
        id: 'power',
        category: ExpenseCategory.UTILITY,
        name: '电费',
        amount: 80,
      },
    ];
    const newItems = oldItems.map((item) => ({ ...item, amount: 40 }));
    const originalPayment = {
      id: 'payment',
      amount: paidAmount,
      method: PaymentMethod.BANK_TRANSFER,
      createdAt: utc('2025-02-01'),
    };
    const expense = {
      id: 'e1',
      masterLeaseId: 'ml1',
      masterLease,
      source: ExpenseSource.CONTRACT,
      billKind: ExpenseBillKind.UTILITY,
      billingDate: utc('2025-02-01'),
      status: paidAmount === 160 ? ExpenseStatus.PAID : ExpenseStatus.UNPAID,
      totalAmount: 160,
      paidAmount,
      revision: 0,
      items: oldItems,
      disbursements: paidAmount > 0 ? [originalPayment] : [],
    };
    const updated = {
      ...expense,
      totalAmount: 80,
      items: newItems,
      status: paidAmount === 80 ? ExpenseStatus.PAID : ExpenseStatus.UNPAID,
    };
    const final = {
      ...updated,
      paidAmount,
      status:
        paidAmount > 80
          ? ExpenseStatus.REFUND_PENDING
          : paidAmount === 80
            ? ExpenseStatus.PAID
            : ExpenseStatus.UNPAID,
      disbursements: updated.disbursements,
    };
    const expenseRepo = {
      findOne: jest
        .fn()
        .mockResolvedValueOnce(expense)
        .mockResolvedValueOnce(expense)
        .mockResolvedValueOnce(final),
      update: jest.fn(),
    };
    const itemRepo = { update: jest.fn() };
    const readingRepo = {
      findOne: jest
        .fn()
        .mockResolvedValueOnce({ value: 100, usageOffset: 0 })
        .mockResolvedValueOnce({ value: 110, usageOffset: 0 })
        .mockResolvedValueOnce({ value: 500, usageOffset: 0 })
        .mockResolvedValueOnce({ value: 550, usageOffset: 0 }),
    };
    const disbursementRepo = {
      create: jest.fn((value) => ({ id: 'recovery', ...value })),
      save: jest.fn((value) => Promise.resolve(value)),
    };
    const auditRepo = { save: jest.fn((value) => Promise.resolve(value)) };
    const repos = new Map<unknown, unknown>([
      [Expense, expenseRepo],
      [ExpenseItem, itemRepo],
      [MeterReading, readingRepo],
      [Disbursement, disbursementRepo],
      [ExpenseAudit, auditRepo],
    ]);
    const manager = { getRepository: (entity: unknown) => repos.get(entity) };
    const dataSource = {
      transaction: (callback: (manager: unknown) => unknown) =>
        callback(manager),
    };
    const service = new ExpenseEngineService(
      dataSource as unknown as DataSource,
      { refreshExpenseTotals: jest.fn() } as unknown as ExpensePaymentsService,
      {} as MasterLeaseQueryService,
      {} as MasterLeaseLifecycleService,
      {
        findApartmentMeter: (_apartmentId: string, type: MeterType) =>
          Promise.resolve({ id: type, multiplier: 1 }),
      } as unknown as MetersService,
    );

    const result = await service.retryExpenseBilling('e1', undefined, {
      reason: '期末读数录高',
      userId: 'user1',
    });
    return { result, disbursementRepo, auditRepo };
  };

  it.each([
    { paidAmount: 0, label: '未付', status: ExpenseStatus.UNPAID },
    { paidAmount: 50, label: '部分付款', status: ExpenseStatus.UNPAID },
    { paidAmount: 160, label: '已付款', status: ExpenseStatus.REFUND_PENDING },
  ])(
    '$label账单更正只产生待追回义务，不自动登记追回现金',
    async ({ paidAmount, status }) => {
      const { result, disbursementRepo, auditRepo } =
        await runCorrection(paidAmount);
      expect(result.totalAmount).toBe(80);
      expect(result.paidAmount).toBe(paidAmount);
      expect(result.status).toBe(status);
      expect(disbursementRepo.save).not.toHaveBeenCalled();
      expect(auditRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'READING_CORRECTION' }),
      );
    },
  );
});
