import * as businessDates from '../src/common/utils/date.util';
import {
  Room,
  RoomStatus,
} from '../src/modules/apartments/entities/room.entity';
import { BillCategory } from '../src/modules/bills/entities/receivable.types';
import { Deposit } from '../src/modules/deposit-accounts/entities/deposit.entity';
import { Settlement } from '../src/modules/checkouts/entities/settlement.entity';
import { saveRoleWithPermissions } from '../src/modules/identity/role-permissions';
import { LeaseCorrections1796860800000 } from '../src/database/migrations/1796860800000-LeaseCorrections';
import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import {
  LeaseBillingCursorService,
  LeasesService,
} from '../src/modules/leases';
import { PaymentMethod } from '../src/shared/payment-method.enum';
import { OutboxPublisher } from '../src/modules/events/outbox-publisher.service';
import { OutboxEvent } from '../src/modules/events/outbox-event.entity';
import { BillRefund } from '../src/modules/bills/entities/bill-refund.entity';
import { PaymentAllocation } from '../src/modules/bills/entities/payment-allocation.entity';
import { BillingEngineService, PaymentsService } from '../src/modules/bills';
import { User } from '../src/modules/identity/entities/user.entity';
import { DataSource } from 'typeorm';
import { createPaidLease } from './paid-lease.fixture';
import { createTestApp, createUser } from './helpers';
import { Bill, BillStatus } from '../src/modules/bills/entities/bill.entity';
import { Lease } from '../src/modules/leases/entities/lease.entity';
import { Payment } from '../src/modules/bills/entities/payment.entity';
import { LeaseCorrectionVersionDto } from '../src/modules/leases/dto/lease-correction.dto';
import { businessDateStart, startOfDay } from '../src/common/utils/date.util';

describe('租约录入更正', () => {
  let app: INestApplication, db: DataSource, headers: Record<string, string>;
  const today = startOfDay(businessDateStart());
  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
    headers = (await createUser(app, 'owner')).headers;
  });
  afterAll(() => app.close());

  /** 从租约正常入口签约，后续预览和确认使用 HTTP 契约。 */
  async function fixture(
    paymentAmount?: number,
    startDate = today.format('YYYY-MM-DD'),
    billingHorizon?: Date,
  ) {
    const { id, req } = await createPaidLease(app, headers, {
      startDate,
      paymentAmount,
      billingHorizon,
    });
    const path = `/api/v1/staff/leases/${id}/corrections`;
    const versions = async () =>
      (
        await req
          .get(path + '/versions')
          .set(headers)
          .expect(200)
      ).body.data as LeaseCorrectionVersionDto[];
    const preview = (input: object) =>
      req
        .post(path + '/preview')
        .set(headers)
        .send(input);
    const submit = (input: object) => req.post(path).set(headers).send(input);
    return { id, req, versions, preview, submit };
  }

  it('提前按协商期限出账后，更正原到期日保留已按新期限出具的账单', async () => {
    const date = (month: number) =>
      today.add(month, 'month').format('YYYY-MM-DD');
    const f = await fixture();
    const { id, req } = f;
    const path = '/api/v1/staff/leases/' + id;
    await req
      .post(path + '/amendments')
      .set(headers)
      .send({ effectiveDate: date(1), endDate: date(8), reason: '核定新期限' })
      .expect(204);
    await app
      .get(BillingEngineService)
      .billUpTo(id, { horizon: today.add(4, 'month').toDate() });
    const repo = db.getRepository(Lease);
    const lease = await repo.findOneByOrFail({ id });
    const input = {
      ...(await f.versions())[0],
      endDate: date(2),
      reason: '核对原期限',
    };
    const bills = db.getRepository(Bill);
    const where = { leaseId: id };
    const rows = await bills.findBy(where);
    expect(
      rows.filter((row) => row.category === BillCategory.RENT).length,
    ).toBeGreaterThan(2);
    const preview = await f.preview(input).expect(201);
    expect(preview.body.data.lines).toEqual([]);
    await f
      .submit({
        ...input,
        previewToken: preview.body.data.token,
        requestId: randomUUID(),
      })
      .expect(201);
    expect(await bills.countBy(where)).toBe(rows.length);
    expect(await repo.findOneByOrFail({ id })).toMatchObject({
      endDate: date(8),
      nextBillingDate: lease.nextBillingDate,
    });
  });

  it.each([-1, 0])(
    '协商延期生效日偏移 %i 天更正原到期日，最终期限仍为协商延期',
    async (offset) => {
      const f = await fixture();
      const { id, req } = f;
      const path = '/api/v1/staff/leases/' + id;
      const contracts = db.getRepository(Lease);
      const extended = today.add(18, 'month').format('YYYY-MM-DD');
      const corrected = today.add(14, 'month').format('YYYY-MM-DD');
      const amendment = {
        effectiveDate: today.add(1, 'month').format('YYYY-MM-DD'),
        endDate: extended,
        reason: '双方约定延期',
      };
      const quote = await req
        .post(path + '/amendments/preview')
        .set(headers)
        .send(amendment)
        .expect(200);
      const effectiveDate = quote.body.data.effectiveDate as string;
      await req
        .post(path + '/amendments')
        .set(headers)
        .send({ ...amendment, expectedEffectiveDate: effectiveDate })
        .expect(204);
      const processingDay = startOfDay(effectiveDate)
        .add(offset, 'day')
        .format('YYYY-MM-DD');
      const actualToday = businessDates.businessToday;
      const clock = jest
        .spyOn(businessDates, 'businessToday')
        .mockImplementation((instant) =>
          instant ? actualToday(instant) : processingDay,
        );
      try {
        const input = {
          ...(await f.versions())[0],
          endDate: corrected,
          reason: '核对原合同到期日',
        };
        const preview = await f.preview(input).expect(201);
        await f
          .submit({
            ...input,
            previewToken: preview.body.data.token,
            requestId: randomUUID(),
          })
          .expect(201);
        const saved = await contracts.findOneByOrFail({ id });
        expect(saved.endDate).toBe(extended);
        expect(saved.rentChanges).toMatchObject([
          { effectiveDate, previousEndDate: corrected, endDate: extended },
        ]);
        expect((await f.versions())[0].endDate).toBe(corrected);
      } finally {
        clock.mockRestore();
      }
    },
  );

  it('反序登记两次期限变更，原期限更正后依次撤销仍还原更正值', async () => {
    const f = await fixture();
    const { id, req } = f;
    const path = '/api/v1/staff/leases/' + id;
    const repo = db.getRepository(Lease);
    const original = await repo.findOneByOrFail({ id });
    const date = (months: number) =>
      today.add(months, 'month').format('YYYY-MM-DD');
    for (const [month, end] of [
      [3, 9],
      [1, 7],
    ]) {
      await req
        .post(path + '/amendments')
        .set(headers)
        .send({
          effectiveDate: date(month),
          endDate: date(end),
          reason: '调整期限',
        })
        .expect(204);
    }
    const lease = await repo.findOneByOrFail({ id });
    expect(lease.endDate).toBe(date(9));
    const [early, late] = lease.rentChanges!;
    expect(early.previousEndDate).toBe(original.endDate);
    expect(late.previousEndDate).toBe(date(7));
    const [version] = await f.versions();
    expect(version.endDate).toBe(original.endDate);
    const input = { ...version, endDate: date(6), reason: '核对原期限' };
    const preview = await f.preview(input).expect(201);
    await f
      .submit({
        ...input,
        previewToken: preview.body.data.token,
        requestId: randomUUID(),
      })
      .expect(201);
    expect((await f.versions())[0].endDate).toBe(date(6));
    expect(await repo.findOneByOrFail({ id })).toMatchObject({
      endDate: date(9),
      rentChanges: [{ previousEndDate: date(6) }, { previousEndDate: date(7) }],
    });
    for (const [change, expected] of [
      [late, date(7)],
      [early, date(6)],
    ] as const) {
      await req
        .post(path + '/amendments/' + change.id + '/cancel')
        .set(headers)
        .send({ revision: 0 })
        .expect(204);
      expect((await repo.findOneByOrFail({ id })).endDate).toBe(expected);
    }
  });

  it.each([
    { refunded: 0, restoredRent: 1000, offset: 200 },
    { refunded: 75, restoredRent: 1000, offset: 125 },
    { refunded: 200, restoredRent: 1000, offset: 0 },
    { refunded: 0, restoredRent: 850, offset: 50 },
  ])(
    '已收清租金更正为 800，实退 $refunded 后改为 $restoredRent，只冲抵 $offset',
    async ({ refunded, restoredRent, offset }) => {
      const f = await fixture();
      const repo = db.getRepository(Bill);
      const original = await repo.findOneByOrFail({
        leaseId: f.id,
        category: BillCategory.RENT,
      });
      const correct = async (rentAmount: number) => {
        const input = {
          ...(await f.versions())[0],
          rentAmount,
          reason: '核对原租金',
        };
        const preview = (await f.preview(input).expect(201)).body.data;
        const requestId = randomUUID();
        await f
          .submit({ ...input, requestId, previewToken: preview.token })
          .expect(201);
        return repo.findOneByOrFail({ correctionId: requestId });
      };
      const credit = await correct(800);
      const refundPath = '/api/v1/staff/bills/' + credit.id + '/refunds';
      if (refunded)
        await f.req
          .post(refundPath)
          .set(headers)
          .send({ requestId: randomUUID(), amount: refunded, method: 'CASH' })
          .expect(201);
      const payments = db.getRepository(Payment);
      const cash = await payments.find({
        where: { leaseId: f.id },
        order: { id: 'ASC' },
      });
      const debit = await correct(restoredRent);
      const receivable = restoredRent - 800 - offset;
      const refundable = 200 - refunded - offset;
      expect(debit).toMatchObject({
        adjustsBillId: original.id,
        totalAmount: restoredRent - 800,
        settlementOffsetAmount: offset,
        paidAmount: offset,
        status: !receivable
          ? BillStatus.PAID
          : offset
            ? BillStatus.PARTIAL
            : BillStatus.UNPAID,
      });
      expect(await repo.findOneByOrFail({ id: credit.id })).toMatchObject({
        adjustsBillId: original.id,
        totalAmount: -200,
        settlementOffsetAmount: offset ? -offset : 0,
        paidAmount: -refunded - offset,
        status: refundable ? BillStatus.REFUND_PENDING : BillStatus.PAID,
      });
      await f.req
        .post(refundPath)
        .set(headers)
        .send({
          requestId: randomUUID(),
          amount: refundable + 1,
          method: 'CASH',
        })
        .expect(400);
      expect(await repo.findOneByOrFail({ id: original.id })).toEqual(original);
      expect(
        await payments.find({ where: { leaseId: f.id }, order: { id: 'ASC' } }),
      ).toEqual(cash);
    },
  );

  it('月末账期并发登记协商价后更正原租金，只调整旧账期并保留新价', async () => {
    let origin = today.add(1, 'month').endOf('month').startOf('day');
    while (origin.date() !== 31 || origin.add(1, 'month').date() === 31)
      origin = origin.add(1, 'month').endOf('month').startOf('day');
    const f = await fixture(
      undefined,
      origin.format('YYYY-MM-DD'),
      origin.toDate(),
    );
    const { id, req } = f;
    const path = '/api/v1/staff/leases/' + id;
    const generate = (date: Date) =>
      app.get(BillingEngineService).billUpTo(id, { horizon: date });
    const repo = db.getRepository(Bill);
    const original = await repo.findOneByOrFail({
      leaseId: id,
      category: BillCategory.RENT,
    });
    const offers = [1200, 1350].map((rentAmount) => ({
      rentAmount,
      effectiveDate: origin.add(1, 'day').format('YYYY-MM-DD'),
      reason: '重新约定租金',
    }));
    const quote = await req
      .post(path + '/amendments/preview')
      .set(headers)
      .send(offers[0])
      .expect(200);
    const effectiveDate = origin.add(1, 'month').format('YYYY-MM-DD');
    expect(quote.body.data.effectiveDate).toBe(effectiveDate);
    const results = await Promise.all(
      offers.map((offer) =>
        req
          .post(path + '/amendments')
          .set(headers)
          .send({ ...offer, expectedEffectiveDate: effectiveDate }),
      ),
    );
    expect(results.map((result) => result.status).sort()).toEqual([204, 409]);
    const agreed =
      offers[results.findIndex((result) => result.status === 204)].rentAmount;
    await generate(origin.add(1, 'month').toDate());
    const correction = {
      ...(await f.versions())[0],
      rentAmount: 900,
      reason: '更正签约租金',
    };
    const preview = (await f.preview(correction).expect(201)).body.data;
    expect(preview.lines).toMatchObject([{ ref: original.ref, amount: -100 }]);
    const submits = await Promise.all(
      [1, 2].map(() =>
        f.submit({
          ...correction,
          previewToken: preview.token,
          requestId: randomUUID(),
        }),
      ),
    );
    expect(submits.map((result) => result.status).sort()).toEqual([201, 409]);
    await generate(origin.add(2, 'month').toDate());
    await generate(origin.add(2, 'month').toDate());
    const bills = await repo.find({
      where: { leaseId: id, category: BillCategory.RENT },
      order: { periodStart: 'ASC' },
    });
    const contract = await db.getRepository(Lease).findOneByOrFail({ id });
    expect(contract.rentChanges).toHaveLength(1);
    expect(contract.nextBillingDate).toBe(
      origin.add(3, 'month').format('YYYY-MM-DD'),
    );
    expect(
      bills
        .filter((row) => !row.adjustsBillId)
        .map((row) => [row.periodStart, row.totalAmount]),
    ).toEqual([
      [origin.format('YYYY-MM-DD'), 1000],
      [effectiveDate, agreed],
      [origin.add(2, 'month').format('YYYY-MM-DD'), agreed],
    ]);
    expect(bills.filter((row) => row.adjustsBillId)).toMatchObject([
      { adjustsBillId: original.id, totalAmount: -100 },
    ]);
  });

  it('续约版本已有账单时，更正远期结束日不重复收取原合同租金', async () => {
    const f = await fixture();
    await f.req
      .post('/api/v1/staff/leases/' + f.id + '/renew')
      .set(headers)
      .send({ endDate: today.add(2, 'year').format('YYYY-MM-DD') })
      .expect(201);
    await app
      .get(BillingEngineService)
      .billUpTo(f.id, { horizon: today.add(1, 'month').toDate() });
    const input = {
      ...(await f.versions())[0],
      endDate: today.add(18, 'month').format('YYYY-MM-DD'),
      reason: '核对远期结束日',
    };
    const preview = (await f.preview(input).expect(201)).body.data;
    expect(preview.lines).toEqual([]);
    await f
      .submit({
        ...input,
        requestId: randomUUID(),
        previewToken: preview.token,
      })
      .expect(201);
  });
  it('待入住起租日提前到今天再恢复，保留待入住计划', async () => {
    const origin = today.add(4, 'day'),
      f = await fixture(undefined, origin.format('YYYY-MM-DD'));
    const lease = await db.getRepository(Lease).findOneByOrFail({ id: f.id });
    for (const date of [today, origin]) {
      const input = {
        ...(await f.versions())[0],
        startDate: date.format('YYYY-MM-DD'),
        reason: '核对',
      };
      const preview = (await f.preview(input).expect(201)).body.data;
      await f
        .submit({
          ...input,
          requestId: randomUUID(),
          previewToken: preview.token,
        })
        .expect(201);
      expect(
        await db.getRepository(Room).findOneByOrFail({ id: lease.roomId }),
      ).toMatchObject({
        status: RoomStatus.PENDING_MOVE_IN,
        handoverOn: date.format('YYYY-MM-DD'),
      });
    }
    expect(
      (await db.getRepository(Lease).findOneByOrFail({ id: f.id }))
        .nextBillingDate,
    ).toEqual(lease.nextBillingDate);
  });
  it('起租日后移超过一个完整账期，正常出账跳过未覆盖期间', async () => {
    const origin = today.add(4, 'day'),
      f = await fixture(undefined, origin.format('YYYY-MM-DD'));
    const start = origin.add(2, 'month').add(2, 'day');
    const input = {
      ...(await f.versions())[0],
      startDate: start.format('YYYY-MM-DD'),
      reason: '核对',
    };
    const preview = (await f.preview(input).expect(201)).body.data;
    expect(preview.nextBillingDate).toBe(
      origin.add(2, 'month').format('YYYY-MM-DD'),
    );
    await f
      .submit({
        ...input,
        requestId: randomUUID(),
        previewToken: preview.token,
      })
      .expect(201);
    await app
      .get(BillingEngineService)
      .billUpTo(f.id, { horizon: origin.add(1, 'month').toDate() });
    const bills = (
      await db.getRepository(Bill).findBy({ leaseId: f.id })
    ).filter(
      (b) =>
        b.name === '房租' &&
        !b.adjustsBillId &&
        String(b.periodStart) === origin.add(1, 'month').format('YYYY-MM-DD'),
    );
    expect(bills).toHaveLength(0);
    await app
      .get(BillingEngineService)
      .billUpTo(f.id, { horizon: start.toDate() });
    const partial = await db.getRepository(Bill).findOneByOrFail({
      leaseId: f.id,
      name: '房租',
      billingCycleStart: origin.add(2, 'month').toDate(),
    });
    const days = origin.add(3, 'month').diff(origin.add(2, 'month'), 'day');
    expect(partial).toMatchObject({
      periodStart: start.format('YYYY-MM-DD'),
      totalAmount: Math.round((100000 * (days - 2)) / days) / 100,
    });
    const restore = {
      ...(await f.versions())[0],
      startDate: origin.format('YYYY-MM-DD'),
      reason: '恢复起租日',
    };
    const restored = (await f.preview(restore).expect(201)).body.data;
    expect(restored.nextBillingDate).toBe(
      origin.add(1, 'month').format('YYYY-MM-DD'),
    );
    await f
      .submit({
        ...restore,
        requestId: randomUUID(),
        previewToken: restored.token,
      })
      .expect(201);
    for (let i = 0; i < 2; i++)
      await app
        .get(BillingEngineService)
        .billUpTo(f.id, { horizon: start.toDate() });
    const rentBills = await db
      .getRepository(Bill)
      .findBy({ leaseId: f.id, category: BillCategory.RENT });
    expect(rentBills.filter((bill) => !bill.adjustsBillId)).toHaveLength(3);
    expect(
      rentBills.reduce(
        (sum, bill) => sum + Math.round(100 * (bill.totalAmount ?? 0)),
        0,
      ),
    ).toBe(300000);
    expect(
      (await db.getRepository(Lease).findOneByOrFail({ id: f.id }))
        .nextBillingDate,
    ).toBe(origin.add(3, 'month').format('YYYY-MM-DD'));
  });
  it('预览协商变更后发生出账，须重新确认实际生效账期', async () => {
    const { id, req } = await fixture();
    const path = '/api/v1/staff/leases/' + id + '/amendments';
    const input = {
      effectiveDate: today.format('YYYY-MM-DD'),
      rentAmount: 1200,
      reason: '双方约定',
    };
    const quote = await req
      .post(path + '/preview')
      .set(headers)
      .send(input)
      .expect(200);
    const effectiveDate = quote.body.data.effectiveDate as string;
    expect(
      (await db.getRepository(Lease).findOneByOrFail({ id })).rentChanges ?? [],
    ).toHaveLength(0);
    await app
      .get(BillingEngineService)
      .billUpTo(id, { horizon: startOfDay(effectiveDate).toDate() });
    await req
      .post(path)
      .set(headers)
      .send({ ...input, expectedEffectiveDate: effectiveDate })
      .expect(409);
    const next = await req
      .post(path + '/preview')
      .set(headers)
      .send(input)
      .expect(200);
    expect(next.body.data.effectiveDate > effectiveDate).toBe(true);
    await req
      .post(path)
      .set(headers)
      .send({ ...input, expectedEffectiveDate: next.body.data.effectiveDate })
      .expect(204);
    expect(
      (await db.getRepository(Lease).findOneByOrFail({ id })).rentChanges,
    ).toHaveLength(1);
  });

  it('同一版租金并发更正只生效一次，退付写入后失败全部回滚，重试不多退', async () => {
    const f = await fixture();
    const input = {
      ...(await f.versions())[0],
      rentAmount: 800,
      reason: '复核租金',
    };
    const previewToken = (await f.preview(input).expect(201)).body.data.token;
    const submit = () =>
      f.submit({ ...input, previewToken, requestId: randomUUID() });
    const responses = await Promise.all([submit(), submit()]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
    const bills = db.getRepository(Bill);
    const credits = await bills.findBy({
      leaseId: f.id,
      status: BillStatus.REFUND_PENDING,
    });
    expect(credits).toHaveLength(1);
    const [credit] = credits;
    const service = app.get(PaymentsService);
    const owner = await db.manager.findOneByOrFail(Payment, { leaseId: f.id });
    const requestId = randomUUID();
    const refund = (key: string) =>
      service.recordRefund(credit.id, owner.recordedById, {
        amount: 150,
        requestId: key,
        method: PaymentMethod.CASH,
      });
    const publisher = app.get(OutboxPublisher);
    const record = publisher.record.bind(publisher);
    let failedId = '';
    const fault = jest
      .spyOn(publisher, 'record')
      .mockImplementationOnce(async (event, manager) => {
        await record(event, manager);
        failedId = event.aggregateId;
        throw new Error('模拟退付事件写入后失败');
      });
    try {
      await expect(refund(requestId)).rejects.toThrow('模拟退付事件写入后失败');
    } finally {
      fault.mockRestore();
    }
    expect(failedId).toBeTruthy();
    expect(
      await db.manager.countBy(OutboxEvent, { aggregateId: failedId }),
    ).toBe(0);
    expect(
      await db.manager.countBy(PaymentAllocation, { billId: credit.id }),
    ).toBe(0);
    expect(await db.manager.countBy(Payment, { leaseId: f.id })).toBe(1);
    expect(
      await db.query('SELECT 1 FROM cash_request_ids WHERE "requestId"=$1', [
        requestId,
      ]),
    ).toEqual([]);
    const remaining = () =>
      db.manager.findOneByOrFail(BillRefund, { billId: credit.id });
    expect(await remaining()).toMatchObject({ remainingAmount: 200 });
    expect(await bills.findOneByOrFail({ id: credit.id })).toMatchObject({
      totalAmount: -200,
      paidAmount: 0,
      status: BillStatus.REFUND_PENDING,
    });
    const [paid, retry] = await Promise.all([
      refund(requestId),
      refund(requestId),
    ]);
    expect(paid.id).toBe(retry.id);
    await expect(refund(randomUUID())).rejects.toThrow('可退付金额');
    expect(await remaining()).toMatchObject({ remainingAmount: 50 });
    expect(await bills.findOneByOrFail({ id: credit.id })).toMatchObject({
      paidAmount: -150,
      status: BillStatus.REFUND_PENDING,
    });
    expect(
      await bills.findOneByOrFail({ id: credit.adjustsBillId! }),
    ).toMatchObject({
      totalAmount: 1000,
      paidAmount: 1000,
      status: BillStatus.PAID,
    });
    expect(
      await db.manager.findBy(PaymentAllocation, { billId: credit.id }),
    ).toMatchObject([{ amount: -150, paymentId: paid.id }]);
    expect(await db.manager.findBy(Payment, { leaseId: f.id })).toHaveLength(2);
    expect(
      await db.manager.countBy(OutboxEvent, { aggregateId: paid.id }),
    ).toBe(1);
  });

  it('已结清租金调减只生成待退款，重复请求及再次更正均保留原现金', async () => {
    const f = await fixture();
    const [version] = await f.versions();
    const input = { ...version, rentAmount: 800, reason: '纸质合同租金为八百' };
    const preview = (await f.preview(input).expect(201)).body.data;
    expect(preview.lines).toMatchObject([
      { name: '房租', amount: -200, collected: 1000 },
    ]);
    const payload = {
      ...input,
      requestId: randomUUID(),
      previewToken: preview.token,
    };
    await Promise.all([
      f.submit(payload).expect(201),
      f.submit(payload).expect(201),
    ]);
    const repo = db.getRepository(Bill);
    const refund = await repo.findOneByOrFail({
      correctionId: payload.requestId,
    });
    expect(refund).toMatchObject({
      totalAmount: -200,
      status: BillStatus.REFUND_PENDING,
    });
    expect(
      await repo.findOneByOrFail({ id: refund.adjustsBillId! }),
    ).toMatchObject({
      issuedAmount: 1000,
      totalAmount: 1000,
      paidAmount: 1000,
    });
    expect(await db.getRepository(Payment).countBy({ leaseId: f.id })).toBe(1);
    const next = {
      ...(await f.versions())[0],
      rentAmount: 850,
      reason: '复核',
    };
    expect((await f.preview(next).expect(201)).body.data.lines).toMatchObject([
      { amount: 50 },
    ]);
    await f.submit({ ...payload, reason: '重用请求' }).expect(409);
  });

  it('月中协商在下次出账生效，整期采用新租金、附加费和水电单价', async () => {
    const f = await fixture();
    const effectiveDate = today.add(10, 'day').format('YYYY-MM-DD');
    const url = `/api/v1/staff/leases/${f.id}`;
    const payload = {
      effectiveDate,
      rentAmount: 700,
      paymentDay: 12,
      waterUnitPrice: 5,
      powerUnitPrice: 1.2,
      fees: [{ name: '管理费', amount: 45 }],
      reason: '双方协商变更',
    };
    await f.req
      .post(url + '/amendments')
      .set(headers)
      .send(payload)
      .expect(204);
    await f.req
      .post(url + '/amendments')
      .set(headers)
      .send(payload)
      .expect(409);
    const contract = await f.req.get(url).set(headers).expect(200);
    const nextDay = today.add(1, 'month');
    expect(contract.body.data.rentChanges).toMatchObject([
      {
        ...payload,
        requestedDate: effectiveDate,
        effectiveDate: nextDay.format('YYYY-MM-DD'),
      },
    ]);
    const bills = db.getRepository(Bill);
    expect(
      await bills.findOneByOrFail({ leaseId: f.id, name: '房租' }),
    ).toMatchObject({
      totalAmount: 1000,
      paidAmount: 1000,
    });
    expect(
      await bills.countBy({
        correctionId: contract.body.data.rentChanges[0].id,
      }),
    ).toBe(0);
    expect(await db.getRepository(Payment).countBy({ leaseId: f.id })).toBe(1);
    await app
      .get(BillingEngineService)
      .billUpTo(f.id, { horizon: today.add(1, 'month').toDate() });
    expect(
      await bills.findOneByOrFail({
        leaseId: f.id,
        name: '房租',
        billingCycleStart: today.add(1, 'month').toDate(),
      }),
    ).toMatchObject({
      totalAmount: 700,
      dueDate: today.add(1, 'month').date(12).format('YYYY-MM-DD'),
    });
    expect(
      await bills.findOneByOrFail({ leaseId: f.id, name: '管理费' }),
    ).toMatchObject({ totalAmount: 45 });
    expect(
      await bills.findOneByOrFail({ leaseId: f.id, name: '水费' }),
    ).toMatchObject({ meterUnitPrice: 5 });
    expect(
      await bills.findOneByOrFail({ leaseId: f.id, name: '电费' }),
    ).toMatchObject({ meterUnitPrice: 1.2 });
  });

  it.each([false, true])(
    '出租合同待生效变更可更正及撤销，撤销=%s',
    async (cancel) => {
      const f = await fixture();
      const repo = db.getRepository(Lease);
      const original = await repo.findOneByOrFail({ id: f.id });
      const day = startOfDay(original.nextBillingDate!);
      const path = `/api/v1/staff/leases/${f.id}`;
      const endDate = day.add(6, 'month').format('YYYY-MM-DD');
      await f.req
        .post(path + '/amendments')
        .set(headers)
        .send({
          effectiveDate: today.format('YYYY-MM-DD'),
          rentAmount: 900,
          endDate,
          reason: '双方确认',
        })
        .expect(204);
      const scheduled = await repo.findOneByOrFail({ id: f.id });
      const change = scheduled.rentChanges![0];
      const mutation = path + '/amendments/' + change.id;
      expect(
        (await f.req.get(path).set(headers).expect(200)).body.data
          .editableRentChangeIds,
      ).toEqual([change.id]);
      await f.req
        .patch(mutation)
        .set(headers)
        .send({
          revision: 0,
          rentAmount: 880,
          waterUnitPrice: 5,
          endDate,
          reason: '核对协商记录',
        })
        .expect(204);
      await f.req
        .post(mutation + '/cancel')
        .set(headers)
        .send({ revision: 0 })
        .expect(409);
      const corrected = (await repo.findOneByOrFail({ id: f.id }))
        .rentChanges![0];
      expect(corrected).toMatchObject({
        id: change.id,
        effectiveDate: change.effectiveDate,
        revision: 1,
        rentAmount: 880,
        previousRevisions: [{ rentAmount: 900 }],
      });
      if (cancel) {
        await f.req
          .post(mutation + '/cancel')
          .set(headers)
          .send({ revision: 1 })
          .expect(204);
        const restored = await repo.findOneByOrFail({ id: f.id });
        expect(restored.endDate).toEqual(original.endDate);
        expect(restored.rentChanges![0].cancelledAt).toBeTruthy();
      }
      await app
        .get(BillingEngineService)
        .billUpTo(f.id, { horizon: day.toDate() });
      expect(
        await db.getRepository(Bill).findOneByOrFail({
          leaseId: f.id,
          name: '房租',
          billingCycleStart: day.toDate(),
        }),
      ).toMatchObject({ totalAmount: cancel ? 1000 : 880 });
      expect(
        (await f.req.get(path).set(headers).expect(200)).body.data
          .editableRentChangeIds,
      ).toEqual([]);
      await f.req
        .patch(mutation)
        .set(headers)
        .send({
          revision: cancel ? 2 : 1,
          rentAmount: 800,
          reason: '尝试修改已出账记录',
        })
        .expect(409);
    },
  );

  it('撤销待生效变更后保留后续期限约定，并同步该次变更的原到期日', async () => {
    const f = await fixture();
    const repo = db.getRepository(Lease);
    const original = await repo.findOneByOrFail({ id: f.id });
    const path = `/api/v1/staff/leases/${f.id}/amendments`;
    const firstEnd = today.add(5, 'month').format('YYYY-MM-DD');
    const secondEnd = today.add(8, 'month').format('YYYY-MM-DD');
    await f.req
      .post(path)
      .set(headers)
      .send({
        effectiveDate: today.format('YYYY-MM-DD'),
        endDate: firstEnd,
        reason: '首次调整期限',
      })
      .expect(204);
    await f.req
      .post(path)
      .set(headers)
      .send({
        effectiveDate: today.add(2, 'month').format('YYYY-MM-DD'),
        endDate: secondEnd,
        reason: '后续调整期限',
      })
      .expect(204);
    const [first, second] = (await repo.findOneByOrFail({ id: f.id }))
      .rentChanges!;
    await f.req
      .post(`${path}/${first.id}/cancel`)
      .set(headers)
      .send({ revision: 0 })
      .expect(204);
    const revised = await repo.findOneByOrFail({ id: f.id });
    expect(revised.endDate).toBe(secondEnd);
    expect(revised.rentChanges).toMatchObject([
      { id: first.id, revision: 1 },
      { id: second.id, endDate: secondEnd, previousEndDate: original.endDate },
    ]);
    await f.req
      .post(`${path}/${second.id}/cancel`)
      .set(headers)
      .send({ revision: 0 })
      .expect(204);
    expect((await repo.findOneByOrFail({ id: f.id })).endDate).toEqual(
      original.endDate,
    );
  });

  it('历史退租后更正租金保留原结算和付款，另开关联冲减单', async () => {
    const f = await fixture();
    const url = `/api/v1/staff/leases/${f.id}/checkout-plan`;
    await f.req
      .post(url)
      .set(headers)
      .send({
        terminateDate: today.format('YYYY-MM-DD'),
        terminationReason: 'MUTUAL',
      })
      .expect(201);
    await f.req
      .post(url + '/settle')
      .set(headers)
      .send({
        refundMethod: 'CASH',
        finalWaterReading: 0,
        finalPowerReading: 0,
      })
      .expect(201);
    const settlements = db.getRepository(Settlement);
    const original = await settlements.findOneByOrFail({
      checkout: { leaseId: f.id },
    });
    const beforeCash = await db
      .getRepository(Payment)
      .countBy({ leaseId: f.id });
    const [version] = await f.versions();
    const input = { ...version, rentAmount: 800, reason: '复核原合同租金' };
    const preview = (await f.preview(input).expect(201)).body.data;
    const requestId = randomUUID();
    expect(preview.lines).toMatchObject([{ amount: -200 }]);
    await f
      .submit({ ...input, requestId, previewToken: preview.token })
      .expect(201);
    const delta = await db
      .getRepository(Bill)
      .findOneByOrFail({ correctionId: requestId });
    expect(delta).toMatchObject({
      totalAmount: -200,
      status: BillStatus.REFUND_PENDING,
    });
    expect(delta.adjustsBillId).toBeTruthy();
    expect(await settlements.findOneByOrFail({ id: original.id })).toEqual(
      original,
    );
    expect(await db.getRepository(Payment).countBy({ leaseId: f.id })).toBe(
      beforeCash,
    );
    const [revised] = await f.versions();
    const depositChange = {
      ...revised,
      depositAmount: 800,
      reason: '押金已如实全额退回',
    };
    const confirmation = (await f.preview(depositChange).expect(201)).body.data;
    expect(confirmation.lines).toEqual([]);
    const depositRequestId = randomUUID();
    await f
      .submit({
        ...depositChange,
        requestId: depositRequestId,
        previewToken: confirmation.token,
      })
      .expect(201);
    expect(
      await db.getRepository(Bill).countBy({ correctionId: depositRequestId }),
    ).toBe(0);
  });

  it('下个账期按月收租并补收押金，延长后的合同继续覆盖新账期', async () => {
    const f = await fixture();
    const day = today.add(1, 'month');
    const endDate = today.add(18, 'month').format('YYYY-MM-DD');
    const path = `/api/v1/staff/leases/${f.id}`;
    // 测试公寓上游期限覆盖延长后的履约区间。
    await db.query(
      'UPDATE master_leases m SET "endDate"=$2 FROM leases l WHERE l.id=$1 AND m.id=l."masterLeaseId"',
      [f.id, endDate],
    );
    await f.req
      .post(path + '/amendments')
      .set(headers)
      .send({
        effectiveDate: today.format('YYYY-MM-DD'),
        rentCycle: 'MONTHLY',
        depositAmount: 1500,
        endDate,
        reason: '确认续订条款',
      })
      .expect(204);
    const deposit = db.getRepository(Deposit);
    expect(await deposit.findOneByOrFail({ leaseId: f.id })).toMatchObject({
      amount: 1000,
      paidAmount: 1000,
    });
    await app
      .get(BillingEngineService)
      .billUpTo(f.id, { horizon: day.toDate() });
    const rows = db.getRepository(Bill);
    expect(
      await rows.findOneByOrFail({
        leaseId: f.id,
        name: '房租',
        billingCycleStart: day.toDate(),
      }),
    ).toMatchObject({
      totalAmount: 1000,
      periodEnd: day.add(1, 'month').subtract(1, 'day').format('YYYY-MM-DD'),
    });
    const hold = await deposit.findOneByOrFail({ leaseId: f.id });
    expect(hold).toMatchObject({ amount: 1500, paidAmount: 1000 });
    const additional = await rows.findOneByOrFail({
      adjustsBillId: hold.billId!,
      name: '房间押金（补收）',
    });
    expect(additional).toMatchObject({ totalAmount: 500 });
    await f.req
      .post(path + '/payments')
      .set(headers)
      .send({
        amount: 500,
        method: 'CASH',
        requestId: randomUUID(),
        statementIds: [additional.statementId],
      })
      .expect(201);
    expect(await deposit.findOneByOrFail({ id: hold.id })).toMatchObject({
      amount: 1500,
      paidAmount: 1500,
    });
  });

  it('原合同押金更正保留已出账的协商押金', async () => {
    const f = await fixture();
    await f.req
      .post('/api/v1/staff/leases/' + f.id + '/amendments')
      .set(headers)
      .send({
        effectiveDate: today.format('YYYY-MM-DD'),
        depositAmount: 1500,
        reason: '重新约定押金',
      })
      .expect(204);
    await app
      .get(BillingEngineService)
      .billUpTo(f.id, { horizon: today.add(1, 'month').toDate() });
    const input = {
      ...(await f.versions())[0],
      depositAmount: 800,
      reason: '原始约定金额录错',
    };
    const preview = (await f.preview(input).expect(201)).body.data;
    expect(preview.lines).toEqual([]);
    await f
      .submit({
        ...input,
        requestId: randomUUID(),
        previewToken: preview.token,
      })
      .expect(201);
    expect(
      await db.getRepository(Deposit).findOneByOrFail({ leaseId: f.id }),
    ).toMatchObject({ amount: 1500 });
  });

  it('拒绝季付变更和更正，保留既有押金约定', async () => {
    const f = await fixture();
    const path = '/api/v1/staff/leases/' + f.id + '/amendments';
    await f.req
      .post(path)
      .set(headers)
      .send({
        effectiveDate: today.add(2, 'month').format('YYYY-MM-DD'),
        depositAmount: 1500,
        reason: '调押金',
      })
      .expect(204);
    await f.req
      .post(path)
      .set(headers)
      .send({
        effectiveDate: today.format('YYYY-MM-DD'),
        rentCycle: 'QUARTERLY',
        reason: '改季付',
      })
      .expect(400);
    await f
      .preview({
        ...(await f.versions())[0],
        rentCycle: 'QUARTERLY',
        reason: '核对原付款周期',
      })
      .expect(400);
    expect(
      (await db.getRepository(Lease).findOneByOrFail({ id: f.id })).rentChanges,
    ).toHaveLength(1);
  });

  it.each([-2, 2])(
    '待入住合同起租日移动 %i 天再还原，净额、下次出账日和原单数均还原',
    async (offset) => {
      const original = today.add(4, 'day');
      const f = await fixture(undefined, original.format('YYYY-MM-DD'));
      const snapshot = async () => {
        const lease = await db
          .getRepository(Lease)
          .findOneByOrFail({ id: f.id });
        const bills = await db.getRepository(Bill).findBy({ leaseId: f.id });
        return {
          cursor: lease.nextBillingDate,
          originals: bills.filter((bill) => !bill.adjustsBillId).length,
          cents: bills.reduce(
            (sum, bill) => sum + Math.round(100 * (bill.totalAmount ?? 0)),
            0,
          ),
        };
      };
      const initial = await snapshot();
      for (const date of [original.add(offset, 'day'), original]) {
        const input = {
          ...(await f.versions())[0],
          startDate: date.format('YYYY-MM-DD'),
          reason: '核对起租日',
        };
        const preview = (await f.preview(input).expect(201)).body.data;
        await f
          .submit({
            ...input,
            requestId: randomUUID(),
            previewToken: preview.token,
          })
          .expect(201);
        await app
          .get(BillingEngineService)
          .billUpTo(f.id, { horizon: today.toDate() });
        expect((await snapshot()).originals).toBe(initial.originals);
      }
      expect(await snapshot()).toEqual(initial);
      for (let i = 0; i < 2; i++)
        await app
          .get(BillingEngineService)
          .billUpTo(f.id, { horizon: original.add(1, 'month').toDate() });
      const rents = (
        await db.getRepository(Bill).findBy({ leaseId: f.id })
      ).filter((b) => b.category === BillCategory.RENT && !b.adjustsBillId);
      expect(rents.map((row) => row.totalAmount)).toEqual([1000, 1000]);
      expect((await snapshot()).cursor).toEqual(
        original.add(2, 'month').format('YYYY-MM-DD'),
      );
    },
  );

  it('起租日后移后按原单的下一个完整月出账，不重复收取月初几天', async () => {
    const origin = today.add(4, 'day');
    const f = await fixture(undefined, origin.format('YYYY-MM-DD'));
    const input = {
      ...(await f.versions())[0],
      startDate: origin.add(2, 'day').format('YYYY-MM-DD'),
      reason: '更正起租日',
    };
    const preview = (await f.preview(input).expect(201)).body.data;
    await f
      .submit({
        ...input,
        requestId: randomUUID(),
        previewToken: preview.token,
      })
      .expect(201);
    const next = origin.add(1, 'month');
    await app
      .get(BillingEngineService)
      .billUpTo(f.id, { horizon: next.toDate() });
    const rents = (
      await db.getRepository(Bill).findBy({ leaseId: f.id })
    ).filter((b) => !b.adjustsBillId && b.category === BillCategory.RENT);
    expect(rents).toHaveLength(2);
    expect(
      rents.find((b) => String(b.periodStart) === next.format('YYYY-MM-DD')),
    ).toMatchObject({ totalAmount: 1000 });
    expect(
      (await db.getRepository(Lease).findOneByOrFail({ id: f.id }))
        .nextBillingDate,
    ).toEqual(origin.add(2, 'month').format('YYYY-MM-DD'));
  });

  it('已入住后允许起租日提前再恢复，仍阻止越过入住日期', async () => {
    const f = await fixture();
    const date = today.subtract(3, 'day').format('YYYY-MM-DD');
    await db.query(
      'UPDATE master_leases m SET "startDate"=$2 FROM leases l WHERE l.id=$1 AND m.id=l."masterLeaseId"',
      [f.id, date],
    );
    const correct = async (startDate: string) => {
      const input = {
        ...(await f.versions())[0],
        startDate,
        reason: '核对起租日',
      };
      const preview = (await f.preview(input).expect(201)).body.data;
      await f
        .submit({
          ...input,
          previewToken: preview.token,
          requestId: randomUUID(),
        })
        .expect(201);
      return preview.lines[0].amount as number;
    };
    const increase = await correct(date);
    expect(increase).toBeGreaterThan(0);
    expect(await correct(today.format('YYYY-MM-DD'))).toBe(-increase);
    await f
      .preview({
        ...(await f.versions())[0],
        startDate: today.add(1, 'day').format('YYYY-MM-DD'),
        reason: '超过已入住日期',
      })
      .expect(409);
  });

  it('同房间的不定期合同持续占用后续日期', async () => {
    const f = await fixture();
    const repo = db.getRepository(Lease);
    await repo.update(f.id, { endDate: null });
    const lease = await repo.findOneByOrFail({ id: f.id });
    await expect(
      db.transaction((manager) =>
        app.get(LeasesService).validateContractDates(
          manager,
          {
            ...lease,
            id: randomUUID(),
            startDate: today.add(2, 'month').toDate(),
          },
          today.add(2, 'month').format('YYYY-MM-DD'),
          today.add(3, 'month').format('YYYY-MM-DD'),
        ),
      ),
    ).rejects.toThrow('同一房间');
  });

  it('已按协商押金结算违约金时，更正原始押金不会改变退租净额', async () => {
    const f = await fixture();
    const date = today.format('YYYY-MM-DD');
    await db.getRepository(Lease).update(f.id, {
      rentChanges: [
        {
          id: randomUUID(),
          operatorId: randomUUID(),
          termsVersionIds: [f.id],
          effectiveDate: date,
          reason: '协商押金',
          depositAmount: 800,
        },
      ],
    });
    const path = '/api/v1/staff/leases/' + f.id + '/checkout-plan';
    await f.req
      .post(path)
      .set(headers)
      .send({ terminateDate: date, terminationReason: 'TENANT' })
      .expect(201);
    await f.req
      .post(path + '/settle')
      .set(headers)
      .send({
        finalWaterReading: 0,
        finalPowerReading: 0,
        refundMethod: 'CASH',
      })
      .expect(201);
    const settlements = db.getRepository(Settlement);
    const original = await settlements.findOneByOrFail({
      checkout: { leaseId: f.id },
    });
    expect(original.tenantPenaltyAmount).toBe(800);
    const input = {
      ...(await f.versions())[0],
      depositAmount: 700,
      reason: '原始金额录错',
    };
    const preview = (await f.preview(input).expect(201)).body.data;
    expect(preview.lines).toEqual([]);
    const requestId = randomUUID();
    await f
      .submit({ ...input, requestId, previewToken: preview.token })
      .expect(201);
    expect(
      await db.getRepository(Bill).countBy({ correctionId: requestId }),
    ).toBe(0);
    expect(await settlements.findOneByOrFail({ id: original.id })).toEqual(
      original,
    );
  });

  it('已退租后更正押金，按原退租责任只补做违约金差额', async () => {
    const f = await fixture();
    const path = `/api/v1/staff/leases/${f.id}/checkout-plan`;
    await f.req
      .post(path)
      .set(headers)
      .send({
        terminateDate: today.format('YYYY-MM-DD'),
        terminationReason: 'TENANT',
      })
      .expect(201);
    await f.req
      .post(path + '/settle')
      .set(headers)
      .send({ finalWaterReading: 0, finalPowerReading: 0 })
      .expect(201);
    const repo = db.getRepository(Settlement);
    const original = await repo.findOneByOrFail({
      checkout: { leaseId: f.id },
    });
    expect(original.tenantPenaltyAmount).toBe(1000);
    const [version] = await f.versions();
    const input = {
      ...version,
      depositAmount: 800,
      reason: '核对原签押金条款',
    };
    const preview = (await f.preview(input).expect(201)).body.data;
    const requestId = randomUUID();
    expect(preview.lines).toMatchObject([{ amount: -200 }]);
    await f
      .submit({ ...input, requestId, previewToken: preview.token })
      .expect(201);
    expect(
      await db.getRepository(Bill).findOneByOrFail({ correctionId: requestId }),
    ).toMatchObject({ totalAmount: -200 });
    expect(await repo.findOneByOrFail({ id: original.id })).toEqual(original);
  });

  it('更正租期调减原已结清租金，并拒绝越出上游合同期限', async () => {
    const f = await fixture();
    const [version] = await f.versions();
    const shortened = today.add(9, 'day').format('YYYY-MM-DD');
    const input = { ...version, endDate: shortened, reason: '核对原合同期限' };
    const preview = (await f.preview(input).expect(201)).body.data;
    const requestId = randomUUID();
    await f
      .submit({ ...input, requestId, previewToken: preview.token })
      .expect(201);
    const bill = await db
      .getRepository(Bill)
      .findOneByOrFail({ correctionId: requestId });
    expect(bill.totalAmount).toBeLessThan(0);
    expect(
      await db.getRepository(Bill).findOneByOrFail({ id: bill.adjustsBillId! }),
    ).toMatchObject({ totalAmount: 1000, paidAmount: 1000 });
    expect(
      await db.getRepository(Lease).findOneByOrFail({ id: f.id }),
    ).toMatchObject({ endDate: shortened });
    const restored = {
      ...(await f.versions())[0],
      endDate: version.endDate,
      reason: '恢复原租期',
    };
    const restoration = (await f.preview(restored).expect(201)).body.data;
    expect(restoration.lines).toMatchObject([{ amount: -bill.totalAmount! }]);
    await f
      .submit({
        ...restored,
        requestId: randomUUID(),
        previewToken: restoration.token,
      })
      .expect(201);
    const [latest] = await f.versions();
    await f
      .preview({ ...latest, endDate: '2099-01-01', reason: '超过上游期限' })
      .expect(409);
  });

  it('收款使预览过期，确认失败时合同与差额均不写入', async () => {
    const f = await fixture(1);
    const input = {
      ...(await f.versions())[0],
      rentAmount: 900,
      reason: '核对合同',
    };
    const preview = (await f.preview(input).expect(201)).body.data;
    await f.req
      .post(`/api/v1/staff/leases/${f.id}/payments`)
      .set(headers)
      .send({ requestId: randomUUID(), amount: 2, method: 'CASH' })
      .expect(201);
    const requestId = randomUUID();
    await f
      .submit({ ...input, requestId, previewToken: preview.token })
      .expect(409);
    expect(
      await db.getRepository(Lease).findOneByOrFail({ id: f.id }),
    ).toMatchObject({ rentAmount: 1000 });
    expect(
      await db.getRepository(Bill).countBy({ correctionId: requestId }),
    ).toBe(0);
  });

  it('原签约更正限定在该版本，漏录附加费可以补收后再更正', async () => {
    const f = await fixture();
    await f.req
      .post(`/api/v1/staff/leases/${f.id}/renew`)
      .set(headers)
      .send({
        rentAmount: 1500,
        endDate: today.add(2, 'year').format('YYYY-MM-DD'),
      })
      .expect(201);
    const [, original] = await f.versions();
    const change = {
      ...original,
      rentAmount: 950,
      fees: [{ name: '管理费', amount: 45 }],
      reason: '原合同复核',
    };
    const preview = (await f.preview(change).expect(201)).body.data;
    expect(preview.lines).toHaveLength(2);
    await f
      .submit({
        ...change,
        requestId: randomUUID(),
        previewToken: preview.token,
      })
      .expect(201);
    const [latest, corrected] = await f.versions();
    expect(latest.rentAmount).toBe(1500);
    expect(corrected.rentAmount).toBe(950);
    const removal = { ...corrected, fees: [], reason: '撤回漏录费用' };
    const second = (await f.preview(removal).expect(201)).body.data;
    expect(second.lines).toMatchObject([{ name: '管理费', amount: -45 }]);
    await f
      .submit({
        ...removal,
        requestId: randomUUID(),
        previewToken: second.token,
      })
      .expect(201);
  });
  it('已出水费按实际用量补差，待抄电费按更正后的单价首次出账', async () => {
    const f = await fixture();
    await app
      .get(BillingEngineService)
      .billUpTo(f.id, { horizon: today.add(1, 'month').toDate() });
    const repo = db.getRepository(Bill);
    const water = await repo.findOneByOrFail({ leaseId: f.id, name: '水费' });
    const power = await repo.findOneByOrFail({ leaseId: f.id, name: '电费' });
    const read = (id: string, value: number) =>
      f.req
        .post(`/api/v1/staff/bills/${id}/utility-reading`)
        .set(headers)
        .send({ currentReading: value })
        .expect(201);
    await read(water.id, 10);
    const input = {
      ...(await f.versions())[0],
      waterUnitPrice: 4.25,
      powerUnitPrice: 0.9,
      reason: '水电合同附件',
    };
    const preview = (await f.preview(input).expect(201)).body.data;
    expect(preview.lines).toMatchObject([{ name: '水费', amount: 2.5 }]);
    const requestId = randomUUID();
    await f
      .submit({ ...input, requestId, previewToken: preview.token })
      .expect(201);
    expect(await repo.findOneByOrFail({ id: water.id })).toMatchObject({
      issuedAmount: 40,
      totalAmount: 40,
    });
    expect(
      await repo.findOneByOrFail({ correctionId: requestId }),
    ).toMatchObject({
      adjustsBillId: water.id,
      statementId: requestId,
      totalAmount: 2.5,
    });
    await read(power.id, 10);
    expect(await repo.findOneByOrFail({ id: power.id })).toMatchObject({
      issuedAmount: 9,
    });
  });

  it('部分收款的应退差额只计实收，租约管理岗位可改备注但不能越权调账', async () => {
    const f = await fixture(1900);
    const account = await createUser(app, 'operator');
    const role = await db.transaction((manager) =>
      saveRoleWithPermissions(manager, {
        code: 'correction-clerk',
        name: '合同录入',
        permissions: ['lease:view', 'lease:manage'],
        system: false,
      }),
    );
    await db.getRepository(User).update(account.userId, { roleId: role.id });
    const version = (await f.versions())[0];
    const input = { ...version, rentAmount: 800, reason: '租金更正' };
    const preview = (await f.preview(input).expect(201)).body.data;
    const line = preview.lines[0];
    expect(line.refund).toBe(Math.max(0, line.collected - 800));
    const payload = {
      ...input,
      requestId: randomUUID(),
      previewToken: preview.token,
    };
    await f.req
      .post(`/api/v1/staff/leases/${f.id}/corrections`)
      .set(account.headers)
      .send(payload)
      .expect(403);
    await f.submit(payload).expect(201);
    const next = {
      ...(await f.versions())[0],
      note: '已核对档案',
      reason: '补充备注',
    };
    const path = `/api/v1/staff/leases/${f.id}/corrections`;
    const note = (
      await f.req
        .post(path + '/preview')
        .set(account.headers)
        .send(next)
        .expect(201)
    ).body.data;
    expect(note.lines).toEqual([]);
    await f.req
      .post(path)
      .set(account.headers)
      .send({ ...next, requestId: randomUUID(), previewToken: note.token })
      .expect(201);
    expect(
      await db.getRepository(Lease).findOneByOrFail({ id: f.id }),
    ).toMatchObject({ note: next.note });
  });
  it('当前版本补录附加费后重跑出账，原账期仅留一张补收，下一期按正确条款出账', async () => {
    const f = await fixture(1);
    const change = {
      ...(await f.versions())[0],
      rentAmount: 850,
      fees: [{ name: '管理费', amount: 30 }],
      reason: '补录合同附加条款',
    };
    const preview = (await f.preview(change).expect(201)).body.data;
    await f
      .submit({
        ...change,
        requestId: randomUUID(),
        previewToken: preview.token,
      })
      .expect(201);
    await app
      .get(LeaseBillingCursorService)
      .resetIfAfter(db.manager, f.id, today.toDate());
    await app
      .get(BillingEngineService)
      .billUpTo(f.id, { horizon: today.add(1, 'month').toDate() });
    const repo = db.getRepository(Bill);
    const fees = await repo.find({
      where: { leaseId: f.id, name: '管理费' },
      order: { billingCycleStart: 'ASC' },
    });
    expect(fees).toMatchObject([
      { source: 'EXTRA', totalAmount: 30 },
      { source: 'PERIODIC', totalAmount: 30 },
    ]);
    expect(
      await repo.findOneByOrFail({
        leaseId: f.id,
        name: '房租',
        billingCycleStart: today.add(1, 'month').toDate(),
      }),
    ).toMatchObject({ issuedAmount: 850 });
  });

  it('迁移按存量续约记录还原出账版本及当时的水电单价', async () => {
    const f = await fixture();
    const engine = app.get(BillingEngineService);
    await engine.billUpTo(f.id, { horizon: today.add(1, 'month').toDate() });
    await f.req
      .post(`/api/v1/staff/leases/${f.id}/renew`)
      .set(headers)
      .send({
        waterUnitPrice: 5,
        endDate: today.add(2, 'year').format('YYYY-MM-DD'),
      })
      .expect(201);
    await engine.billUpTo(f.id, { horizon: today.add(2, 'month').toDate() });
    const [renewal] = await f.versions();
    const runner = db.createQueryRunner();
    await runner.startTransaction();
    try {
      const migration = new LeaseCorrections1796860800000();
      await migration.down(runner);
      await migration.up(runner);
      const water = await runner.manager.getRepository(Bill).find({
        where: { leaseId: f.id, name: '水费' },
        order: { billingCycleStart: 'ASC' },
      });
      expect(water).toMatchObject([
        { termsVersionId: null, meterUnitPrice: 4 },
        { termsVersionId: renewal.versionId, meterUnitPrice: 5 },
      ]);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });
});
