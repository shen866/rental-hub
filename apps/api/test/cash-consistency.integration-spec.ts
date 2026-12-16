import { createTestApp, createUser, enterFixture } from './helpers';
import {
  ExpenseEngineService,
  ExpensePaymentsService,
} from '../src/modules/expenses';
import {
  Expense,
  ExpenseSource,
  ExpenseStatus,
} from '../src/modules/expenses/entities/expense.entity';
import { Disbursement } from '../src/modules/expenses/entities/disbursement.entity';
import { Lease } from '../src/modules/leases/entities/lease.entity';
import { businessDateStart } from '../src/common/utils/date.util';
import { ConflictException, INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { PaymentsService } from '../src/modules/bills';
import { Payment } from '../src/modules/bills/entities/payment.entity';
import { PaymentRefund } from '../src/modules/bills/entities/payment-refund.entity';
import { PaymentMethod } from '../src/shared/payment-method.enum';
import { Bill } from '../src/modules/bills/entities/bill.entity';
import { createPaidLease, createUnpaidFee } from './paid-lease.fixture';

describe('收款、退款与冲正并发一致性', () => {
  let app: INestApplication;
  let db: DataSource;
  let owner: Awaited<ReturnType<typeof createUser>>;
  let service: PaymentsService;
  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
    owner = await createUser(app, 'owner');
    service = app.get(PaymentsService);
  });
  afterAll(() => app.close());

  it('两个租约同时提交同一交易号，只有归属租约可重放且不可改金额或方式', async () => {
    enterFixture(app, owner.headers);
    const a = await createPaidLease(app, owner.headers);
    const b = await createPaidLease(app, owner.headers);
    const input = {
      transactionId: randomUUID(),
      amount: 120,
      method: PaymentMethod.WECHAT,
    };
    const pay = (id: string, params = input) =>
      service.recordLeasePayment(id, owner.userId, {
        ...params,
        requestId: randomUUID(),
      });
    const results = await Promise.allSettled([pay(a.id), pay(b.id)]);
    const rows = await db.manager.findBy(Payment, {
      transactionId: input.transactionId,
    });
    expect(rows).toHaveLength(1);
    const [original] = rows;
    const other = original.leaseId === a.id ? b.id : a.id;
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((r) => r.status === 'rejected')?.reason).toBeInstanceOf(
      ConflictException,
    );
    expect(await pay(original.leaseId)).toMatchObject([{ id: original.id }]);
    await expect(pay(other)).rejects.toThrow(ConflictException);
    await expect(
      pay(original.leaseId, { ...input, amount: 121 }),
    ).rejects.toThrow(ConflictException);
    await expect(
      pay(original.leaseId, { ...input, method: PaymentMethod.CASH }),
    ).rejects.toThrow(ConflictException);
  });

  it('交易号换请求键重试仍须保持原账单顺序和收款日期，不能改写已核销金额', async () => {
    enterFixture(app, owner.headers);
    const { id } = await createPaidLease(app, owner.headers);
    const first = await createUnpaidFee(app, id, '服务费', 100);
    const second = await createUnpaidFee(app, id, '维护费', 80);
    const bill = (billId: string) =>
      db.manager.findOneByOrFail(Bill, { id: billId });
    const a = (await bill(first.id)).statementId!;
    const b = (await bill(second.id)).statementId!;
    const transactionId = randomUUID();
    const pay = (statementIds: string[], paidAt?: string) =>
      service.recordLeasePayment(id, owner.userId, {
        requestId: randomUUID(),
        transactionId,
        statementIds,
        paidAt,
        method: PaymentMethod.WECHAT,
        amount: 130,
      });
    const [original] = await pay([a, b]);
    expect(await pay([a, b])).toMatchObject([{ id: original.id }]);
    await expect(pay([b, a])).rejects.toThrow(ConflictException);
    await expect(pay([])).rejects.toThrow(ConflictException);
    await expect(pay([a, b], original.paidAt.toISOString())).rejects.toThrow(
      ConflictException,
    );
    expect((await bill(first.id)).paidAmount).toBe(100);
    expect((await bill(second.id)).paidAmount).toBe(30);
    expect(await db.manager.countBy(Payment, { transactionId })).toBe(1);
  });

  it('同一原收款重复退款只退一次，不同请求竞争余额不超退，退款后不能冲正', async () => {
    enterFixture(app, owner.headers);
    const { id } = await createPaidLease(app, owner.headers);
    const [payment] = await service.recordLeasePayment(id, owner.userId, {
      amount: 100,
      method: PaymentMethod.CASH,
    });
    const refund = (requestId: string, amount: number) =>
      service.recordPaymentRefund(payment.id, owner.userId, {
        requestId,
        amount,
        method: PaymentMethod.CASH,
      });
    const key = randomUUID();
    const [first, retry] = await Promise.all([
      refund(key, 30),
      refund(key, 30),
    ]);
    expect(first.id).toBe(retry.id);
    await expect(refund(key, 31)).rejects.toThrow(ConflictException);
    const results = await Promise.allSettled([
      refund(randomUUID(), 50),
      refund(randomUUID(), 50),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(
      results.find((r) => r.status === 'rejected')?.reason.message,
    ).toContain('可退金额');
    await expect(
      service.reversePayment(payment.id, owner.userId, '退款后冲正'),
    ).rejects.toThrow('已登记实际退款');
    expect(
      await db.manager.findOneByOrFail(Payment, { id: payment.id }),
    ).toMatchObject({ amount: 100, unallocatedAmount: 20, reversedAt: null });
    expect(
      await db.manager.findBy(PaymentRefund, { paymentId: payment.id }),
    ).toHaveLength(2);
    expect(
      await db.manager.countBy(Payment, { reversalOfId: payment.id }),
    ).toBe(0);
  });

  it('整租付款和单笔付款争用同一应付，禁止超付，重复冲正只产生一笔负流水', async () => {
    enterFixture(app, owner.headers);
    const { id } = await createPaidLease(app, owner.headers);
    const { masterLeaseId } = await db.manager.findOneByOrFail(Lease, { id });
    await app
      .get(ExpenseEngineService)
      .billExpensesUpTo(masterLeaseId, { horizon: businessDateStart() });
    const rent = await db.manager.findOneByOrFail(Expense, {
      masterLeaseId,
      source: ExpenseSource.CONTRACT,
    });
    const expenses = app.get(ExpensePaymentsService);
    const input = { amount: 2000, method: PaymentMethod.BANK_TRANSFER };
    const result = await Promise.allSettled([
      expenses.recordMasterLeasePayment(masterLeaseId, owner.userId, {
        ...input,
        requestId: randomUUID(),
      }),
      expenses.recordExpensePayment(rent.id, owner.userId, {
        ...input,
        requestId: randomUUID(),
      }),
    ]);
    expect(result.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(
      result.find((r) => r.status === 'rejected')?.reason.message,
    ).toContain('剩余应付');
    const readRent = () => db.manager.findOneByOrFail(Expense, { id: rent.id });
    expect(await readRent()).toMatchObject({
      totalAmount: 3000,
      paidAmount: 2000,
    });
    const payment = await db.manager.findOneByOrFail(Disbursement, {
      expenseId: rent.id,
    });
    const reverse = () =>
      expenses.reverseDisbursement(payment.id, owner.userId, '误付');
    const reversed = await Promise.allSettled([reverse(), reverse()]);
    expect(reversed.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(
      reversed.find((r) => r.status === 'rejected')?.reason.message,
    ).toContain('已冲正');
    expect(await readRent()).toMatchObject({
      paidAmount: 0,
      status: ExpenseStatus.UNPAID,
    });
    const cash = await db.manager.findBy(Disbursement, { expenseId: rent.id });
    expect(cash.map((row) => row.amount).sort((a, b) => a - b)).toEqual([
      -2000, 2000,
    ]);
    expect(cash.find((row) => row.amount < 0)?.reversalOfId).toBe(payment.id);
  });
});
