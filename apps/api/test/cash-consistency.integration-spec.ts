import {
  createMember,
  createTestApp,
  createUser,
  enterFixture,
} from './helpers';
import {
  ExpenseEngineService,
  ExpensePaymentsService,
} from '../src/modules/expenses';
import {
  Expense,
  ExpenseSource,
  ExpenseStatus,
} from '../src/modules/expenses/entities/expense.entity';
import request from 'supertest';
import { ExpenseAudit } from '../src/modules/expenses/entities/expense-audit.entity';
import {
  ExpenseCategory,
  ExpenseItem,
} from '../src/modules/expenses/entities/expense-item.entity';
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
    await expect(pay([b, a])).rejects.toThrow(
      '同一外部交易号不能用于不同收款请求',
    );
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

  it('同合同分期独立付款，重试不重复入账且不能换单或改付款参数', async () => {
    enterFixture(app, owner.headers);
    const { id } = await createPaidLease(app, owner.headers);
    const { masterLeaseId } = await db.manager.findOneByOrFail(Lease, { id });
    const insert = async (date: string, amount: number) => {
      const billingDate = new Date(date);
      const row = await db.manager.save(Expense, {
        masterLeaseId,
        billingDate,
        periodStart: billingDate,
        dueDate: billingDate,
        totalAmount: amount,
        source: ExpenseSource.CONTRACT,
        status: ExpenseStatus.UNPAID,
      });
      await db.manager.save(ExpenseItem, {
        expenseId: row.id,
        category: ExpenseCategory.RENT,
        name: '房租',
        amount,
        periodStart: billingDate,
        periodEnd: billingDate,
      });
      return row.id;
    };
    const recent = await insert('2020-02-01', 800);
    const oldest = await insert('2020-01-01', 1000);
    const expenses = app.get(ExpensePaymentsService);
    const request = {
      requestId: randomUUID(),
      amount: 200,
      method: PaymentMethod.CASH,
      paidAt: new Date(),
    };
    const pay = () =>
      expenses.recordExpensePayment(recent, owner.userId, request);
    const [first, replay] = await Promise.all([pay(), pay()]);
    expect(replay.id).toBe(first.id);
    expect(
      await db.manager.findOneByOrFail(Expense, { id: oldest }),
    ).toMatchObject({ paidAmount: 0, status: ExpenseStatus.UNPAID });
    await expect(
      expenses.recordExpensePayment(oldest, owner.userId, request),
    ).rejects.toThrow(ConflictException);
    for (const change of [
      { amount: 201 },
      { paidAt: undefined },
      { method: PaymentMethod.BANK_TRANSFER },
    ]) {
      await expect(
        expenses.recordExpensePayment(recent, owner.userId, {
          ...request,
          ...change,
        }),
      ).rejects.toThrow(ConflictException);
    }
    const oldRequestId = randomUUID();
    await db.query(
      `INSERT INTO cash_request_ids ("requestId",kind,"targetId") VALUES ($1,'master-lease-payment',$2)`,
      [oldRequestId, masterLeaseId],
    );
    await expect(
      expenses.recordExpensePayment(recent, owner.userId, {
        requestId: oldRequestId,
        amount: 200,
        method: PaymentMethod.CASH,
      }),
    ).rejects.toThrow(ConflictException);
    const full = {
      requestId: randomUUID(),
      amount: 1000,
      method: PaymentMethod.CASH,
    };
    const paid = await expenses.recordExpensePayment(
      oldest,
      owner.userId,
      full,
    );
    await expect(
      expenses.recordExpensePayment(oldest, owner.userId, full),
    ).resolves.toMatchObject({ id: paid.id });
    for (const [expenseId, amount, status] of [
      [oldest, 1000, ExpenseStatus.PAID],
      [recent, 200, ExpenseStatus.UNPAID],
    ] as const) {
      expect(await db.manager.findBy(Disbursement, { expenseId })).toEqual([
        expect.objectContaining({ expenseId, amount }),
      ]);
      expect(
        await db.manager.findOneByOrFail(Expense, { id: expenseId }),
      ).toMatchObject({ paidAmount: amount, status });
    }
  });

  it('手工支出付款写入后失败整体回滚，响应丢失后同键并发重试只登记一次', async () => {
    enterFixture(app, owner.headers);
    const { apartmentId } = await createPaidLease(app, owner.headers);
    const data = {
      apartmentId,
      expenseCategory: '维修',
      amount: 100,
      method: 'CASH',
      occurredDate: '2026-01-05',
      requestId: randomUUID(),
    };
    const post = (changes: object = {}) =>
      request(app.getHttpServer())
        .post('/api/v1/staff/expenses/manual')
        .set(owner.headers)
        .send({ ...data, ...changes });
    const counts = () =>
      Promise.all([
        db.manager.count(Expense),
        db.manager.count(ExpenseItem),
        db.manager.count(Disbursement),
        db.manager.count(ExpenseAudit),
      ]);
    const before = await counts();
    const payments = app.get(ExpensePaymentsService);
    const pay = payments.recordExpensePayment.bind(payments);
    const fault = jest
      .spyOn(payments, 'recordExpensePayment')
      .mockImplementationOnce(async (...args) => {
        await pay(...args);
        throw new ConflictException('模拟付款失败');
      });
    try {
      expect((await post().expect(409)).body.message).toContain('模拟付款失败');
    } finally {
      fault.mockRestore();
    }
    expect(await counts()).toEqual(before);
    const [first, second] = await Promise.all([
      post().expect(201),
      post({ paid: true }).expect(201),
    ]);
    const id = first.body.data.id as string;
    expect(second.body.data.id).toBe(id);
    expect((await post().expect(201)).body.data.id).toBe(id);
    for (const change of [
      { amount: 101 },
      { method: 'WECHAT' },
      { paid: false },
      { expenseCategory: '保洁' },
      { occurredDate: '2026-01-06' },
    ])
      await post(change).expect(409);
    expect(await counts()).toEqual(before.map((n) => n + 1));
    expect(
      await db.manager.findBy(Disbursement, { expenseId: id }),
    ).toMatchObject([
      { amount: 100, method: 'CASH', paidAt: new Date(data.occurredDate) },
    ]);
  });

  it('手工支出重试以原始登记为准，不能覆盖已调整的金额或由其他成员重放', async () => {
    enterFixture(app, owner.headers);
    const { apartmentId } = await createPaidLease(app, owner.headers);
    const member = await createMember(app, owner.headers, ['expense:manage']);
    const original = {
      apartmentId,
      expenseCategory: '保洁',
      amount: 100,
      paid: false,
      occurredDate: '2026-01-05',
    };
    const requestId = randomUUID();
    const post = (headers: Record<string, string>, amount = original.amount) =>
      request(app.getHttpServer())
        .post('/api/v1/staff/expenses/manual')
        .set(headers)
        .send({ ...original, amount, requestId });
    const id = (await post(owner.headers).expect(201)).body.data.id as string;
    await request(app.getHttpServer())
      .post('/api/v1/staff/expenses/' + id + '/adjust')
      .set(owner.headers)
      .send({ ...original, amount: 120, revision: 0, reason: '补计用料' })
      .expect(201);
    await post(member.headers).expect(409);
    await post(owner.headers, 120).expect(409);
    expect((await post(owner.headers).expect(201)).body.data).toMatchObject({
      id,
      totalAmount: 120,
      revision: 1,
    });
    expect(await db.manager.countBy(ExpenseAudit, { expenseId: id })).toBe(2);
    expect(await db.manager.countBy(Disbursement, { expenseId: id })).toBe(0);
  });

  it('两个不同请求争用同一应付，禁止超付，重复冲正只产生一笔负流水', async () => {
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
      expenses.recordExpensePayment(rent.id, owner.userId, {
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
