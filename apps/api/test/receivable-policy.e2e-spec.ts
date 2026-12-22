import {
  createMember,
  createTestApp,
  createUser,
  enterFixture,
} from './helpers';
import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource, In } from 'typeorm';
import { businessDateStart, startOfDay } from '../src/common/utils/date.util';
import { MeterType } from '../src/modules/apartments/entities/meter.entity';
import { Bill, BillSource } from '../src/modules/bills/entities/bill.entity';
import {
  AmountConfirmation,
  BillCategory,
} from '../src/modules/bills/entities/receivable.types';
import { PaymentAllocation } from '../src/modules/bills/entities/payment-allocation.entity';
import { PaymentsService } from '../src/modules/bills';
import { Payment } from '../src/modules/bills/entities/payment.entity';
import { PaymentRefund } from '../src/modules/bills/entities/payment-refund.entity';
import { createReceivable } from '../src/modules/bills/utils/create-receivable';
import { createPaidLease, createUnpaidFee } from './paid-lease.fixture';

describe('账期、减免与核销追缴 (e2e)', () => {
  let app: INestApplication;
  let db: DataSource;
  let headers: Record<string, string>;
  const date = startOfDay(businessDateStart()).format('YYYY-MM-DD');
  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
    headers = (await createUser(app, 'owner')).headers;
  });
  afterAll(async () => {
    await app.close();
  });
  const fixture = () => createPaidLease(app, headers, { startDate: date });
  type Fixture = Awaited<ReturnType<typeof fixture>>;
  const cash = (amount: number) => ({
    requestId: randomUUID(),
    amount,
    method: 'CASH',
  });
  async function fee(f: Fixture) {
    return (await createUnpaidFee(app, f.id, '服务费', 100)).id;
  }
  async function ledger(f: Fixture, period = date.slice(0, 7)) {
    const result = await f.req
      .get('/api/v1/staff/ledger/apartments/' + f.apartmentId)
      .query({ period })
      .set(headers)
      .expect(200);
    return result.body.data;
  }
  const billPath = (id: string) => '/api/v1/staff/bills/' + id;

  const paymentPath = (leaseId: string) =>
    '/api/v1/staff/leases/' + leaseId + '/payments';

  async function statementIdOf(id: string) {
    return (await db.getRepository(Bill).findOneByOrFail({ id })).statementId;
  }

  it('催收和今日到期均按整单交租日统计，忽略待抄费用，收齐后同步移除', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const today = startOfDay(date);
    const yesterday = today.subtract(1, 'day').toDate();
    const tomorrow = today.add(1, 'day').toDate();
    const overdue = randomUUID();
    const dueToday = randomUUID();
    const summary = async () =>
      (
        await f.req
          .get('/api/v1/staff/bills/pending-summary')
          .set(headers)
          .expect(200)
      ).body.data;
    const baseline = await summary();
    await db.transaction(async (manager) => {
      const header = {
        leaseId: f.id,
        source: BillSource.EXTRA,
        billingCycleStart: today.toDate(),
        billingDate: today.toDate(),
      };
      for (const [statementId, dueDate] of [
        [overdue, yesterday],
        [dueToday, today.toDate()],
        [randomUUID(), tomorrow],
      ] as const) {
        await createReceivable(
          manager,
          { ...header, statementId, dueDate },
          { category: BillCategory.RENT, name: '房租', amount: 2000 },
        );
        await createReceivable(
          manager,
          { ...header, statementId, dueDate: tomorrow },
          { category: BillCategory.FEE, name: '管理费', amount: 100 },
        );
      }
      await createReceivable(
        manager,
        { ...header, dueDate: yesterday },
        {
          category: BillCategory.UTILITY,
          name: '待抄水费',
          meterType: MeterType.WATER,
          amount: null,
          confirmation: AmountConfirmation.MISSING_READING,
        },
      );
    });
    const reminders = async () =>
      (
        await f.req.get('/api/v1/staff/reminders').set(headers).expect(200)
      ).body.data.filter(
        (item: { metadata: { statementId?: string } }) =>
          item.metadata.statementId === overdue,
      );
    expect(await reminders()).toEqual([
      expect.objectContaining({ description: '账单逾期 1 天，待收 ¥2100.00' }),
    ]);
    const overdueTotals = await f.req
      .get('/api/v1/staff/bills/overdue-summary')
      .set(headers)
      .expect(200);
    expect(overdueTotals.body.data.byApartment).toContainEqual(
      expect.objectContaining({
        apartmentId: f.apartmentId,
        count: 1,
        amount: 2100,
      }),
    );
    await f.req
      .get('/api/v1/staff/bills/statements/' + overdue)
      .set(headers)
      .expect(200);
    const list = async () =>
      (
        await f.req
          .get('/api/v1/staff/bills/statements')
          .query({ leaseId: f.id, dueToday: true })
          .set(headers)
          .expect(200)
      ).body.data;
    expect(await list()).toMatchObject({
      total: 1,
      items: [{ id: dueToday, collectibleAmount: 2100 }],
    });
    expect(await summary()).toMatchObject({
      dueTodayCount: baseline.dueTodayCount + 1,
      dueTodayAmount: baseline.dueTodayAmount + 2100,
    });
    await f.req
      .post('/api/v1/staff/leases/' + f.id + '/payments')
      .set(headers)
      .send({ ...cash(4200), statementIds: [dueToday, overdue] })
      .expect(201);
    expect(await list()).toMatchObject({ total: 0, items: [] });
    expect(await reminders()).toHaveLength(0);
    expect(await summary()).toMatchObject({
      dueTodayCount: baseline.dueTodayCount,
      dueTodayAmount: baseline.dueTodayAmount,
    });
  });

  it('账单跨页按逾期、交租日、编号排列，未出账排末，自动收款优先旧整单', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const day = (offset: number) =>
      startOfDay(date).add(offset, 'day').toDate();
    const paid = await db.manager.find(Bill, {
      where: { leaseId: f.id },
      order: { id: 'ASC' },
    });
    expect(paid.length).toBeGreaterThan(0);
    const [future, today, older, oldest, settled, pending] =
      await db.transaction(async (manager) => {
        const header = {
          leaseId: f.id,
          source: BillSource.EXTRA,
          billingCycleStart: day(0),
        };
        const add = (due: number, amount: number) =>
          createReceivable(
            manager,
            { ...header, billingDate: day(-10 - due), dueDate: day(due) },
            {
              category: BillCategory.FEE,
              name: '费用' + due,
              amount,
            },
          );
        return [
          await add(1, 100),
          await add(0, 100),
          await add(-2, 1000),
          await add(-5, 600),
          await add(-8, 50),
          await createReceivable(
            manager,
            { ...header, billingDate: day(0), dueDate: null },
            {
              category: BillCategory.UTILITY,
              name: '缺读数',
              meterType: MeterType.WATER,
              amount: null,
              confirmation: AmountConfirmation.MISSING_READING,
            },
          ),
        ];
      });
    await f.req
      .post('/api/v1/staff/leases/' + f.id + '/payments')
      .set(headers)
      .send({ ...cash(50), statementIds: [settled.statementId] })
      .expect(201);
    // 已收单日期更早，仍应排在所有逾期单之后。当天同日费用按 UUID 打破平局。
    const sameDay = [today.id, ...paid.map((b) => b.id)].sort();
    const expected = [
      oldest.id,
      older.id,
      settled.id,
      ...sameDay,
      future.id,
      pending.id,
    ];
    const seen: string[] = [];
    for (let page = 1; page <= Math.ceil(expected.length / 2); page++) {
      const res = await f.req
        .get('/api/v1/staff/bills')
        .set(headers)
        .query({ leaseId: f.id, page, pageSize: 2 })
        .expect(200);
      expect(res.body.data.total).toBe(expected.length);
      seen.push(...res.body.data.items.map((b: Bill) => b.id));
    }
    expect(seen).toEqual(expected);
    const result = await f.req
      .post('/api/v1/staff/leases/' + f.id + '/payments')
      .set(headers)
      .send(cash(800))
      .expect(201);
    const paymentId = result.body.data[0].id as string;
    const allocations = await db.manager.findBy(PaymentAllocation, {
      paymentId,
    });
    expect(allocations).toHaveLength(2);
    expect(allocations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ billId: oldest.id, amount: 600 }),
        expect.objectContaining({ billId: older.id, amount: 200 }),
      ]),
    );
    expect(
      await db.manager.findOneByOrFail(Bill, { id: older.id }),
    ).toMatchObject({ paidAmount: 200, totalAmount: 1000 });
  });

  it.each([true, false])(
    '两张账单按选中顺序分摊 150 元，B 单优先 %s',
    async (bFirst) => {
      enterFixture(app, headers);
      const f = await fixture();
      const a = randomUUID(),
        b = randomUUID();
      const header = {
        leaseId: f.id,
        source: BillSource.EXTRA,
        billingCycleStart: new Date(date),
        billingDate: new Date(date),
        dueDate: new Date(date),
      };
      await db.transaction(async (manager) => {
        for (const [statementId, amount] of [
          [a, 100],
          [b, 200],
        ] as const) {
          await createReceivable(
            manager,
            { ...header, statementId },
            { category: BillCategory.FEE, name: '附加费', amount },
          );
        }
      });
      const url = '/api/v1/staff/leases/' + f.id + '/payments';
      const input = { ...cash(150), statementIds: bFirst ? [b, a] : [a, b] };
      const pay = () => f.req.post(url).set(headers).send(input).expect(201);
      const [first, replay] = await Promise.all([pay(), pay()]);
      expect(first.body.data[0].id).toBe(replay.body.data[0].id);
      const bills = db.getRepository(Bill);
      expect((await bills.findOneByOrFail({ statementId: a })).paidAmount).toBe(
        bFirst ? 0 : 100,
      );
      expect((await bills.findOneByOrFail({ statementId: b })).paidAmount).toBe(
        bFirst ? 150 : 50,
      );
      await f.req
        .post(url)
        .set(headers)
        .send({ ...input, statementIds: [...input.statementIds].reverse() })
        .expect(409);
      await f.req
        .post(url)
        .set(headers)
        .send({ ...cash(1), statementIds: [b, randomUUID()] })
        .expect(400);
    },
  );

  it('十一月用电按所属十二月整单计应收，一月到账仅计一月实收', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const header = {
      leaseId: f.id,
      source: BillSource.EXTRA,
      billingCycleStart: new Date('2024-11-01'),
      billingDate: new Date('2024-12-01'),
      dueDate: new Date('2024-12-10'),
    };
    const statementId = randomUUID();
    const power = await db.transaction(async (manager) => {
      await createReceivable(
        manager,
        { ...header, statementId },
        { name: '已确认零元费用', category: BillCategory.FEE, amount: 0 },
      );
      return createReceivable(
        manager,
        { ...header, statementId, dueDate: new Date('2025-01-02') },
        {
          name: '电费',
          category: BillCategory.UTILITY,
          periodStart: new Date('2024-11-01'),
          periodEnd: new Date('2024-11-30'),
          amount: 80,
        },
      );
    });
    const statements = await f.req
      .get('/api/v1/staff/bills/statements')
      .query({ billingMonth: '2024-12', leaseId: f.id })
      .set(headers)
      .expect(200);
    expect(statements.body.data.items).toEqual([
      expect.objectContaining({
        id: statementId,
        billingMonth: '2024-12',
        totalAmount: 80,
        collectibleAmount: 80,
      }),
    ]);
    const detail = await f.req.get(billPath(power.id)).set(headers).expect(200);
    expect(detail.body.data.billingMonth).toBe('2024-12');
    expect(detail.body.data.periodStart.slice(0, 10)).toBe('2024-11-01');
    expect(detail.body.data.periodEnd.slice(0, 10)).toBe('2024-11-30');
    const fees = await f.req
      .get('/api/v1/staff/bills')
      .query({ billingMonth: '2024-12', leaseId: f.id })
      .set(headers)
      .expect(200);
    expect(fees.body.data.items).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: power.id })]),
    );
    expect(await ledger(f, '2024-11')).toMatchObject({
      receivable: 0,
      remaining: 0,
      received: 0,
    });
    expect(await ledger(f, '2024-12')).toMatchObject({
      receivable: 80,
      remaining: 80,
      received: 0,
      utilityDiff: 80,
      billProgress: { receivable: 80, received: 0 },
    });
    await f.req
      .post(paymentPath(f.id))
      .set(headers)
      .send({
        ...cash(80),
        statementIds: [await statementIdOf(power.id)],
        paidAt: '2025-01-01T00:15:00+08:00',
      })
      .expect(201);
    expect(await ledger(f, '2024-12')).toMatchObject({
      receivable: 80,
      remaining: 0,
      received: 0,
      billProgress: { receivable: 80, received: 80 },
    });
    expect(await ledger(f, '2025-01')).toMatchObject({
      receivable: 0,
      remaining: 0,
      received: 80,
      billProgress: { receivable: 0, received: 0 },
    });
  });

  it('100 元原额、10 元差额与 90 元整单实收独立留痕，重试不重复', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const id = await fee(f);
    const before = await ledger(f);
    const url = billPath(id) + '/differences';
    const leaseUrl = paymentPath(f.id);
    const target = await db.getRepository(Bill).findOneByOrFail({ id });
    const input = {
      ...cash(90),
      statementIds: [target.statementId],
      note: '减免后实收',
    };
    const adjustment = {
      requestId: randomUUID(),
      revision: target.revision,
      type: 'REDUCTION',
      amount: 10,
      reason: '减免尾款',
    };
    const collector = await createMember(app, headers, ['payment:collect']);
    await f.req.post(url).set(collector.headers).send(adjustment).expect(403);
    await f.req
      .post(leaseUrl)
      .set(headers)
      .send({ ...input, discountAmount: 10 })
      .expect(400);
    const [first, repeat] = await Promise.all([
      f.req.post(url).set(headers).send(adjustment).expect(201),
      f.req.post(url).set(headers).send(adjustment).expect(201),
    ]);
    expect(first.body.data.id).toBe(repeat.body.data.id);
    const pay = () =>
      f.req.post(leaseUrl).set(collector.headers).send(input).expect(201);
    const [one, two] = await Promise.all([pay(), pay()]);
    expect(one.body.data[0].id).toBe(two.body.data[0].id);
    const bills = db.getRepository(Bill);
    const original = await bills.findOneByOrFail({ id });
    expect(original).toMatchObject({
      issuedAmount: 100,
      totalAmount: 100,
      paidAmount: 100,
      settlementOffsetAmount: 10,
    });
    const differences = await bills.findBy({ adjustsBillId: id });
    expect(differences).toHaveLength(1);
    expect(differences[0]).toMatchObject({
      adjustmentType: 'REDUCTION',
      issuedAmount: -10,
      settlementOffsetAmount: -10,
    });
    expect(differences[0].statementId).not.toEqual(original.statementId);
    const payment = await db.getRepository(Payment).findOneOrFail({
      where: { requestId: input.requestId },
      relations: { allocations: true },
    });
    expect(payment).toMatchObject({
      amount: 90,
      discountAmount: 0,
      unallocatedAmount: 0,
      allocations: [{ billId: id, amount: 90, discountAmount: 0 }],
    });
    expect(await ledger(f)).toMatchObject({
      remaining: before.remaining - 100,
      receivable: before.receivable - 10,
      received: before.received + 90,
      billProgress: {
        receivable: before.billProgress.receivable - 10,
        received: before.billProgress.received + 90,
      },
    });
    await f.req
      .post(leaseUrl)
      .set(headers)
      .send({ ...input, amount: 89 })
      .expect(409);
  });

  it('混合收款及次月原款退款只将各自发生月的经营部分计入实收', async () => {
    enterFixture(app, headers);
    const f = await createPaidLease(app, headers, {
      startDate: date,
      paymentAmount: 2100,
    });
    const payments = db.getRepository(Payment);
    const payment = await payments.findOneByOrFail({ leaseId: f.id });
    const refund = await f.req
      .post('/api/v1/staff/payments/' + payment.id + '/refunds')
      .set(headers)
      .send(cash(2100))
      .expect(201);
    await payments.update(payment.id, {
      paidAt: new Date('2091-01-31T15:59:00Z'),
    });
    await db.getRepository(PaymentRefund).update(refund.body.data.id, {
      refundedAt: new Date('2091-01-31T16:01:00Z'),
    });
    for (const [period, amount] of [
      ['2091-01', 1100],
      ['2091-02', -1100],
    ] as const) {
      const summary = await f.req
        .get('/api/v1/staff/payments/summary')
        .set(headers)
        .query({ period })
        .expect(200);
      expect(summary.body.data.amount).toBe(amount);
      expect((await ledger(f, period)).received).toBe(amount);
    }
  });

  it('工作台按到期月汇总租金和经营支出，剔除混收押金，区分预收款和跨月实付', async () => {
    enterFixture(app, headers);
    const f = await createPaidLease(app, headers, {
      startDate: date,
      paymentAmount: 2100,
    });
    expect(await ledger(f)).toMatchObject({
      received: 1100,
      billProgress: { receivable: 1000, received: 1000 },
    });
    const expense = await f.req
      .post('/api/v1/staff/expenses/manual')
      .set(headers)
      .send({
        apartmentId: f.apartmentId,
        expenseCategory: '维修费',
        amount: 100,
        occurredDate: '2024-11-30',
        dueDate: '2024-12-10',
        paid: false,
      })
      .expect(201);
    await f.req
      .post('/api/v1/staff/expenses/' + expense.body.data.id + '/pay')
      .set(headers)
      .send({ ...cash(60), paidAt: '2025-01-01T00:15:00+08:00' })
      .expect(201);
    expect(await ledger(f, '2024-11')).toMatchObject({
      billProgress: { payable: 0, paid: 0 },
    });
    expect(await ledger(f, '2024-12')).toMatchObject({
      paid: 0,
      billProgress: { payable: 100, paid: 60 },
    });
    expect(await ledger(f, '2025-01')).toMatchObject({
      paid: 60,
      billProgress: { payable: 0, paid: 0 },
    });
    const overview = await f.req
      .get('/api/v1/staff/ledger/overview')
      .set(headers)
      .query({ period: '2024-12' })
      .expect(200);
    expect(overview.body.data.billProgress).toMatchObject({
      payable: 100,
      paid: 60,
    });
  });

  it('不同租约并发误用同一减免请求编号时，只开一张差额单', async () => {
    enterFixture(app, headers);
    const first = await fixture();
    const second = await fixture();
    const ids = await Promise.all([fee(first), fee(second)]);
    const inputs = await db.getRepository(Bill).findBy({ id: In(ids) });
    const requestId = randomUUID();
    const results = await Promise.all(
      ids.map((id) =>
        first.req
          .post(billPath(id) + '/differences')
          .set(headers)
          .send({
            requestId,
            revision: inputs.find((bill) => bill.id === id)!.revision,
            amount: 10,
            type: 'REDUCTION',
            reason: '租约减免',
          }),
      ),
    );
    expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
    const loser = ids[results.findIndex((result) => result.status === 409)];
    const bills = db.getRepository(Bill);
    expect(await bills.findBy({ adjustsBillId: In(ids) })).toMatchObject([
      {
        id: results.find((result) => result.status === 201)!.body.data.id,
        totalAmount: -10,
      },
    ]);
    expect(await bills.findOneByOrFail({ id: loser })).toEqual(
      inputs.find((b) => b.id === loser),
    );
    expect(
      await db.getRepository(Bill).findOneByOrFail({
        id: results.find((r) => r.status === 201)!.body.data.id,
      }),
    ).toMatchObject({
      adjustsBillId: ids[results.findIndex((result) => result.status === 201)],
    });
  });

  it('历史减免保留原分摊记录，冲正后原单重新待收', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const base = (await ledger(f)).billProgress;
    const id = await fee(f);
    const { body } = await f.req
      .post(paymentPath(f.id))
      .set(headers)
      .send({ ...cash(90), statementIds: [await statementIdOf(id)] })
      .expect(201);
    const paymentId = body.data[0].id as string;
    // 按旧版本的数据库格式还原一笔 90 元实收、10 元减免。
    await db.transaction(async (manager) => {
      await manager
        .getRepository(Payment)
        .update(paymentId, { discountAmount: 10 });
      await manager
        .getRepository(PaymentAllocation)
        .update({ paymentId, billId: id }, { discountAmount: 10 });
      await app.get(PaymentsService).refreshBillTotals(id, manager);
    });
    expect((await ledger(f)).billProgress).toMatchObject({
      received: base.received + 90,
      receivable: base.receivable + 90,
    });
    const detail = await f.req.get(billPath(id)).set(headers).expect(200);
    expect(detail.body.data).toMatchObject({
      paidAmount: 100,
      collectibleAmount: 0,
      adjustmentBills: [],
      payments: [{ amount: 90, discountAmount: 10 }],
    });
    await f.req
      .post('/api/v1/staff/payments/' + paymentId + '/reverse')
      .set(headers)
      .send({ note: '历史误收冲正' })
      .expect(201);
    expect((await ledger(f)).billProgress).toMatchObject({
      received: base.received,
      receivable: base.receivable + 100,
    });
    const reopened = await f.req.get(billPath(id)).set(headers).expect(200);
    expect(reopened.body.data).toMatchObject({
      paidAmount: 0,
      collectibleAmount: 100,
      adjustmentBills: [],
    });
    expect(
      await db.getRepository(Payment).findOneByOrFail({ id: paymentId }),
    ).toMatchObject({ amount: 90, discountAmount: 10 });
  });

  it('整单收款拒绝将同一请求号用于其他账单', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const other = await fee(f);
    const id = await fee(f);
    const input = cash(90);
    await f.req
      .post(paymentPath(f.id))
      .set(headers)
      .send({ ...input, statementIds: [await statementIdOf(other)] })
      .expect(201);
    await f.req
      .post(paymentPath(f.id))
      .set(headers)
      .send({ ...input, statementIds: [await statementIdOf(id)] })
      .expect(409);
    expect(await db.getRepository(Bill).findOneByOrFail({ id })).toMatchObject({
      paidAmount: 0,
      settlementOffsetAmount: 0,
    });
    expect(
      await db.getRepository(Payment).countBy({ requestId: input.requestId }),
    ).toBe(1);
  });

  it('100 元收 80 元后核销，普通收款跳过尾款，整单追缴 5 元后剩余损失 15 元', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const due = startOfDay(businessDateStart()).subtract(1, 'day');
    const period = due.format('YYYY-MM');
    const bill = await db.transaction((manager) =>
      createReceivable(
        manager,
        {
          leaseId: f.id,
          source: BillSource.EXTRA,
          billingCycleStart: due.toDate(),
          billingDate: due.toDate(),
          dueDate: due.toDate(),
        },
        { name: '服务费', category: BillCategory.FEE, amount: 100 },
      ),
    );
    const id = bill.id;
    const url = billPath(id);
    await f.req
      .post(paymentPath(f.id))
      .set(headers)
      .send({ ...cash(80), statementIds: [await statementIdOf(id)] })
      .expect(201);
    const reminders = () =>
      f.req.get('/api/v1/staff/bills/overdue-summary').set(headers).expect(200);
    expect((await reminders()).body.data.byApartment).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ apartmentId: f.apartmentId, amount: 20 }),
      ]),
    );
    await f.req
      .post(url + '/write-off')
      .set(headers)
      .send({ note: '确认尾款损失' })
      .expect(201);
    const detail = () => f.req.get(url).set(headers).expect(200);
    expect((await detail()).body.data).toMatchObject({
      collectibleAmount: 0,
      recoverableAmount: 20,
      status: 'WRITTEN_OFF',
    });
    expect((await reminders()).body.data.byApartment).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ apartmentId: f.apartmentId }),
      ]),
    );
    const pending = await f.req
      .get('/api/v1/staff/bills/pending-by-lease')
      .set(headers)
      .expect(200);
    expect(pending.body.data).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ leaseId: f.id, pending: 20 }),
      ]),
    );
    const statementId = (await detail()).body.data.statementId;
    expect(
      (
        await f.req
          .get('/api/v1/staff/bills/statements/' + statementId)
          .set(headers)
          .expect(200)
      ).body.data.collectibleAmount,
    ).toBe(0);
    const outstanding = await f.req
      .get('/api/v1/staff/bills/statements')
      .query({ leaseId: f.id, hasUnsettled: true })
      .set(headers)
      .expect(200);
    expect(outstanding.body.data.items).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: statementId })]),
    );
    expect(await ledger(f, period)).toMatchObject({
      writeOffLoss: 20,
      remaining: 0,
    });
    await f.req
      .post(paymentPath(f.id))
      .set(headers)
      .send({ ...cash(1), statementIds: [statementId] })
      .expect(400);
    const ordinary = await f.req
      .post('/api/v1/staff/leases/' + f.id + '/payments')
      .set(headers)
      .send(cash(1))
      .expect(201);
    expect(ordinary.body.data[0].unallocatedAmount).toBe(1);
    const before = await ledger(f, period);
    const cashBefore = (await ledger(f)).received;
    const input = cash(5);
    const recover = () =>
      f.req
        .post('/api/v1/staff/bills/statements/' + statementId + '/recoveries')
        .set(headers)
        .send(input)
        .expect(201);
    expect((await recover()).body.data.id).toBe((await recover()).body.data.id);
    expect((await detail()).body.data).toMatchObject({
      collectibleAmount: 0,
      recoverableAmount: 15,
      paidAmount: 85,
      status: 'WRITTEN_OFF',
    });
    expect((await ledger(f)).received).toBe(cashBefore + 5);
    expect(await ledger(f, period)).toMatchObject({
      writeOffLoss: 15,
      remaining: 0,
      receivable: before.receivable,
      grossProfit: before.grossProfit + 5,
    });
    await f.req
      .post('/api/v1/staff/bills/statements/' + statementId + '/recoveries')
      .set(headers)
      .send(cash(16))
      .expect(400);
  });

  it('整单追缴分摊到同一账单的两项核销费用', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const statementId = randomUUID();
    const fees = await db.transaction(async (manager) => {
      const header = {
        leaseId: f.id,
        source: BillSource.EXTRA,
        statementId,
        billingCycleStart: new Date(date),
        billingDate: new Date(date),
        dueDate: new Date(date),
      };
      const base = { category: BillCategory.FEE, amount: 80 };
      const water = await createReceivable(manager, header, {
        ...base,
        name: '附加用水费',
      });
      const power = await createReceivable(manager, header, {
        ...base,
        name: '附加用电费',
      });
      return [water, power];
    });
    for (const fee of fees) {
      await f.req
        .post(billPath(fee.id) + '/write-off')
        .set(headers)
        .send({ note: '确认尾款损失' })
        .expect(201);
    }
    const url = '/api/v1/staff/bills/statements/' + statementId;
    const input = cash(120);
    const recovery = () =>
      f.req
        .post(url + '/recoveries')
        .set(headers)
        .send(input)
        .expect(201);
    const [first, replay] = await Promise.all([recovery(), recovery()]);
    expect(first.body.data.id).toBe(replay.body.data.id);
    const statement = await f.req.get(url).set(headers).expect(200);
    expect(statement.body.data.recoverableAmount).toBe(40);
    expect(
      statement.body.data.fees.map((fee: Bill) => fee.paidAmount).sort(),
    ).toEqual([40, 80]);
    expect(
      await db.getRepository(Payment).countBy({ requestId: input.requestId }),
    ).toBe(1);
  });
});
