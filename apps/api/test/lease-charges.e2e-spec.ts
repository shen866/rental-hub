import { ManagementHandover } from '../src/modules/master-leases/entities/management-handover.entity';
import {
  createMember,
  createTestApp,
  createUser,
  enterFixture,
  switchToNewApartment,
} from './helpers';
import * as businessDates from '../src/common/utils/date.util';
import { MeterReading } from '../src/modules/apartments/entities/meter-reading.entity';
import request from 'supertest';
import { MeterType } from '../src/modules/apartments/entities/meter.entity';
import {
  requireBillAmount,
  Bill,
  BillSource,
  BillStatus,
} from '../src/modules/bills/entities/bill.entity';
import { BillAudit } from '../src/modules/bills/entities/bill-audit.entity';
import { LeaseCharge } from '../src/modules/bills/entities/lease-charge.entity';
import { Checkout } from '../src/modules/inspections/entities/checkout.entity';
import { BillCategory } from '../src/modules/bills/entities/receivable.types';
import { LeaseFee } from '../src/modules/leases/entities/lease-fee.entity';
import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { createPaidLease, createUnpaidFee } from './paid-lease.fixture';
import { DataSource, In } from 'typeorm';
import { businessDateStart, startOfDay } from '../src/common/utils/date.util';
import { Room } from '../src/modules/apartments/entities/room.entity';
import { LeaseBillingCursorService } from '../src/modules/leases';
import {
  Lease,
  LegacyLeaseStage,
} from '../src/modules/leases/entities/lease.entity';
import { Payment } from '../src/modules/bills/entities/payment.entity';
import { PaymentRefund } from '../src/modules/bills/entities/payment-refund.entity';
import { Settlement } from '../src/modules/checkouts/entities/settlement.entity';
import { Deposit } from '../src/modules/deposit-accounts/entities/deposit.entity';
import { BillingEngineService } from '../src/modules/bills';

/** 使用真实数据库验证合同外费用、钥匙资金及退租轧差。 */
describe('合同外收费 (e2e)', () => {
  let app: INestApplication;
  let db: DataSource;
  let headers: Record<string, string>;
  const now = startOfDay(businessDateStart());
  const date = now.format('YYYY-MM-DD');

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
    headers = (await createUser(app, 'owner')).headers;
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => {
    await app.close();
  });

  /** 复用已收首款的租约，按用例指定费用和实收额。 */
  function fixture(
    startDate?: string,
    paymentAmount?: number,
    fees: { name: string; amount: number }[] = [],
  ) {
    return createPaidLease(app, headers, {
      startDate,
      paymentAmount,
      fees,
    });
  }

  it('交割原账限账单查看权限，排除经营应收且拒绝收款和调差', async () => {
    enterFixture(app, headers);
    const { req, id } = await fixture(date, 600);
    const path = '/api/v1/staff/bills/handover/' + id;
    const account = await createMember(app, headers, 'partner');
    const { masterLeaseId } = await db
      .getRepository(Lease)
      .findOneByOrFail({ id });
    const rent = await db
      .getRepository(Bill)
      .findOneByOrFail({ leaseId: id, category: BillCategory.RENT });
    await req
      .get(path)
      .set(headers)
      .expect(200)
      .expect(({ body }) => {
        expect(body.data.total).toBe(0);
      });
    await db.getRepository(ManagementHandover).insert({
      masterLeaseId,
      operatorId: account.userId,
      handedOverAt: new Date(),
      recipient: '历史接管方',
      leases: [],
    });
    await db
      .getRepository(Lease)
      .update(id, { managementHandoverId: masterLeaseId });
    await req.get(path).set(account.headers).expect(403);
    const archived = await req.get(path).set(headers).expect(200);
    expect(archived.body.data.items).toContainEqual(
      expect.objectContaining({
        ref: rent.ref,
        totalAmount: 1000,
        paidAmount: 600,
      }),
    );
    const current = await req
      .get('/api/v1/staff/bills')
      .query({ leaseId: id })
      .set(headers)
      .expect(200);
    expect(current.body.data.total).toBe(0);
    await req
      .post('/api/v1/staff/leases/' + id + '/payments')
      .set(headers)
      .send({ amount: 20, method: 'CASH', requestId: randomUUID() })
      .expect(400);
    await req
      .post('/api/v1/staff/bills/' + rent.id + '/differences')
      .set(headers)
      .send({
        type: 'REDUCTION',
        amount: 20,
        reason: '交割后减免',
        revision: rent.revision,
        requestId: randomUUID(),
      })
      .expect(400);
    const after = await req.get(path).set(headers).expect(200);
    expect(after.body.data).toEqual(archived.body.data);
  });

  it('仅授予台账权限即可核对当月实收与剩余应收', async () => {
    enterFixture(app, headers);
    const { req, apartmentId } = await fixture(date, 600);
    const account = await createMember(app, headers, 'partner');
    const result = await req
      .get(`/api/v1/staff/ledger/apartments/${apartmentId}`)
      .query({ period: date.slice(0, 7) })
      .set(account.headers)
      .expect(200);
    expect(result.body.data).toMatchObject({
      received: 600,
      remaining: 400,
      paid: 0,
      writeOffLoss: 0,
    });
    await req.get('/api/v1/staff/bills').set(account.headers).expect(403);
  });

  it('指定较新的账单优先收款，再核销其他账单并保留预付款；并发重试只产生一笔实收', async () => {
    enterFixture(app, headers);
    const f = await fixture(date);
    const { id: other } = await createUnpaidFee(app, f.id, '维修费', 70);
    const { id: preferred } = await createUnpaidFee(
      app,
      f.id,
      '临时服务费',
      100,
    );
    const url = `/api/v1/staff/leases/${f.id}/payments`;
    const statementOf = async (id: string) =>
      (await db.getRepository(Bill).findOneByOrFail({ id })).statementId!;
    const preferredStatement = await statementOf(preferred);
    const otherStatement = await statementOf(other);
    const input = {
      requestId: randomUUID(),
      statementIds: [preferredStatement, otherStatement],
      amount: 130,
      method: 'WECHAT',
      note: '按指定账单收款',
    };
    const pay = () => f.req.post(url).set(headers).send(input).expect(201);
    const [first, replay] = await Promise.all([pay(), pay()]);
    expect(first.body.data[0].id).toBe(replay.body.data[0].id);
    const bills = db.getRepository(Bill);
    expect((await bills.findOneByOrFail({ id: preferred })).paidAmount).toBe(
      100,
    );
    expect((await bills.findOneByOrFail({ id: other })).paidAmount).toBe(30);
    const payments = db.getRepository(Payment);
    expect(await payments.countBy({ requestId: input.requestId })).toBe(1);
    await f.req
      .post(url)
      .set(headers)
      .send({ ...input, statementIds: [otherStatement, preferredStatement] })
      .expect(409);
    const rest = await f.req
      .post(url)
      .set(headers)
      .send({
        ...input,
        requestId: randomUUID(),
        statementIds: [otherStatement],
        amount: 60,
      })
      .expect(201);
    expect(rest.body.data[0]).toMatchObject({
      amount: 60,
      unallocatedAmount: 20,
    });
    const advance = await f.req
      .post(url)
      .set(headers)
      .send({ requestId: randomUUID(), amount: 15, method: 'CASH' })
      .expect(201);
    expect(advance.body.data[0]).toMatchObject({
      amount: 15,
      unallocatedAmount: 15,
      billId: null,
    });
  });

  it('整单收款优先指定账单，费用减免独立更新整单余额', async () => {
    enterFixture(app, headers);
    const f = await fixture(date, 1, [{ name: '管理费', amount: 50 }]);
    const rentBefore = await db
      .getRepository(Bill)
      .findOneByOrFail({ leaseId: f.id, category: BillCategory.RENT });
    const fee = await db
      .getRepository(Bill)
      .findOneByOrFail({ leaseId: f.id, name: '管理费' });
    const input = { requestId: randomUUID(), amount: 20, method: 'CASH' };
    await f.req
      .post(`/api/v1/staff/bills/${fee.id}/payments`)
      .set(headers)
      .send(input)
      .expect(404);
    const paid = await f.req
      .post(`/api/v1/staff/leases/${f.id}/payments`)
      .set(headers)
      .send({ ...input, statementIds: [fee.statementId] })
      .expect(201);
    expect(paid.body.data[0].billId).toBe(rentBefore.id);
    expect(
      await db.getRepository(Bill).findOneByOrFail({ id: fee.id }),
    ).toMatchObject({ paidAmount: 0, status: 'UNPAID' });
    expect(
      await db.getRepository(Bill).findOneByOrFail({ id: rentBefore.id }),
    ).toMatchObject({ paidAmount: rentBefore.paidAmount + 20 });
    const detail = await f.req
      .get(`/api/v1/staff/bills/${fee.id}`)
      .set(headers)
      .expect(200);
    expect(detail.body.data).not.toHaveProperty('items');
    expect(detail.body.data).toMatchObject({
      category: 'FEE',
      name: '管理费',
      totalAmount: 50,
      collectibleAmount: 50,
    });
    const list = () =>
      f.req
        .get('/api/v1/staff/bills/statements')
        .query({ leaseId: f.id })
        .set(headers)
        .expect(200);
    const original = (await list()).body.data.items[0];
    expect(original).toMatchObject({
      totalAmount: 2050,
      paidAmount: 21,
      collectibleAmount: 2029,
    });
    expect(original.fees).toHaveLength(3);
    const adjustment = await f.req
      .post(`/api/v1/staff/bills/${fee.id}/differences`)
      .set(headers)
      .send({
        type: 'REDUCTION',
        requestId: randomUUID(),
        revision: detail.body.data.revision,
        reason: '减免管理费',
        amount: 10,
      })
      .expect(201);
    expect(adjustment.body.data).toMatchObject({
      totalAmount: -10,
      paidAmount: -10,
      status: 'PAID',
      adjustsBillId: fee.id,
    });
    const after = await list();
    expect(after.body.data.total).toBe(2);
    expect(after.body.data.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: original.id,
          ref: original.ref,
          totalAmount: 2050,
          paidAmount: 21,
          collectibleAmount: 2019,
        }),
        expect.objectContaining({ totalAmount: -10, paidAmount: 0 }),
      ]),
    );
    const receipt = {
      requestId: randomUUID(),
      statementIds: [original.id],
      amount: 2019,
      method: 'CASH',
    };
    const collect = () =>
      f.req
        .post(`/api/v1/staff/leases/${f.id}/payments`)
        .set(headers)
        .send(receipt)
        .expect(201);
    const [payment, replay] = await Promise.all([collect(), collect()]);
    expect(replay.body.data[0].id).toBe(payment.body.data[0].id);
    const settled = await f.req
      .get(`/api/v1/staff/bills/statements/${original.id}`)
      .set(headers)
      .expect(200);
    expect(settled.body.data).toMatchObject({
      totalAmount: 2050,
      paidAmount: 2040,
      collectibleAmount: 0,
    });
  });

  it('按交租月份筛选整单，同月分次出账分别列示', async () => {
    enterFixture(app, headers);
    const f = await fixture(date);
    const makeBill = (
      name: string,
      billingCycleStart: string,
      dueDate: string,
    ) =>
      db.getRepository(Bill).save({
        leaseId: f.id,
        ref: `MONTH-${randomUUID()}`,
        name,
        category: BillCategory.UTILITY,
        source: BillSource.EXTRA,
        billingDate: new Date('2026-10-20'),
        billingCycleStart: new Date(billingCycleStart),
        periodStart: new Date('2026-09-01'),
        periodEnd: new Date('2026-09-30'),
        dueDate: new Date(dueDate),
        totalAmount: 10,
        confirmedAmount: 10,
        paidAmount: 0,
      });
    const first = await makeBill('水费', '2026-10-01', '2026-11-05');
    const second = await makeBill('电费', '2026-10-23', '2026-11-25');
    const nextYear = await makeBill('水费', '2027-10-01', '2027-11-05');
    const list = (billingMonth: string, hasUnsettled = false) =>
      f.req
        .get('/api/v1/staff/bills/statements')
        .query({ leaseId: f.id, billingMonth, hasUnsettled })
        .set(headers)
        .expect(200);
    const november = (await list('2026-11')).body.data.items;
    expect(november).toHaveLength(2);
    expect(november).toEqual(
      expect.arrayContaining(
        [first, second].map((item) =>
          expect.objectContaining({
            billingMonth: '2026-11',
            fees: [expect.objectContaining({ id: item.id })],
          }),
        ),
      ),
    );
    expect((await list('2027-11')).body.data.items[0].fees[0].id).toBe(
      nextYear.id,
    );
    await db.getRepository(Bill).update([second.id, nextYear.id], {
      status: BillStatus.PAID,
      paidAmount: 10,
    });
    expect((await list('2026-11', true)).body.data.items).toMatchObject([
      { fees: [{ id: first.id }] },
    ]);
    expect((await list('2027-11', true)).body.data.items).toEqual([]);
  });

  it('并发补出同一账期仅增加一次租金；缺读数仍推进到下一期', async () => {
    enterFixture(app, headers);
    const f = await fixture(date);
    const engine = app.get(BillingEngineService);
    const horizon = now.add(1, 'month').toDate();
    const dueRent = {
      leaseId: f.id,
      source: BillSource.PERIODIC,
      category: BillCategory.RENT,
    };
    const issue = () => engine.billUpTo(f.id, { horizon });
    const [first, second] = await Promise.all([issue(), issue()]);
    expect(
      [first, second].filter((result) => result.billIds.length > 0),
    ).toHaveLength(1);
    expect(await db.getRepository(Bill).findBy(dueRent)).toEqual([
      expect.objectContaining({ totalAmount: 1000, status: BillStatus.UNPAID }),
    ]);
    const lease = await db.getRepository(Lease).findOneByOrFail({ id: f.id });
    expect(startOfDay(lease.nextBillingDate!).format('YYYY-MM-DD')).toBe(
      now.add(2, 'month').format('YYYY-MM-DD'),
    );
    expect((await issue()).billIds).toEqual([]);
  });

  it('出账游标写入失败时回滚当期全部费用，重试可完整补出', async () => {
    enterFixture(app, headers);
    const f = await fixture(date);
    const bills = db.getRepository(Bill);
    const leases = db.getRepository(Lease);
    const firstPeriod = await bills.countBy({ leaseId: f.id });
    const before = await leases.findOneByOrFail({ id: f.id });
    const issue = () =>
      app
        .get(BillingEngineService)
        .billUpTo(f.id, { horizon: now.add(1, 'month').toDate() });
    const advance = jest
      .spyOn(app.get(LeaseBillingCursorService), 'advance')
      .mockRejectedValueOnce(new Error('测试：游标写入失败'));
    try {
      await expect(issue()).rejects.toThrow('游标写入失败');
    } finally {
      advance.mockRestore();
    }
    expect(await bills.countBy({ leaseId: f.id })).toBe(firstPeriod);
    expect(
      (await leases.findOneByOrFail({ id: f.id })).nextBillingDate,
    ).toEqual(before.nextBillingDate);
    const issued = await issue();
    const period = await bills.findBy({
      leaseId: f.id,
      source: BillSource.PERIODIC,
    });
    expect(period.map((bill) => bill.name).sort()).toEqual(
      ['房租', '水费', '电费'].sort(),
    );
    expect(issued.billIds.sort()).toEqual(period.map((bill) => bill.id).sort());
  });

  it('收款和退款重试复用原流水，超额退款或改额重放不改变已收额', async () => {
    enterFixture(app, headers);
    const f = await fixture(date, 1, [{ name: '管理费', amount: 50 }]);
    const fee = await db
      .getRepository(Bill)
      .findOneByOrFail({ leaseId: f.id, name: '管理费' });
    const receipt = { requestId: randomUUID(), amount: 20, method: 'CASH' };
    const collect = () =>
      f.req
        .post(`/api/v1/staff/leases/${f.id}/payments`)
        .set(headers)
        .send({ ...receipt, statementIds: [fee.statementId] })
        .expect(201);
    const [first, replay] = await Promise.all([collect(), collect()]);
    const paymentId = first.body.data[0].id as string;
    expect(replay.body.data[0].id).toBe(paymentId);
    expect(
      await db.getRepository(Payment).countBy({ requestId: receipt.requestId }),
    ).toBe(1);
    const refund = (requestId: string, amount: number) =>
      f.req
        .post(`/api/v1/staff/payments/${paymentId}/refunds`)
        .set(headers)
        .send({ requestId, amount, method: 'CASH' });
    const key = randomUUID();
    const returned = await refund(key, 8).expect(201);
    const retried = await refund(key, 8).expect(201);
    expect(retried.body.data.id).toBe(returned.body.data.id);
    const listed = await f.req
      .get('/api/v1/staff/payments')
      .query({ paymentId })
      .set(headers)
      .expect(200);
    expect(listed.body.data.items).toMatchObject([
      {
        id: paymentId,
        amount: 20,
        refunds: [{ id: returned.body.data.id, amount: 8 }],
      },
    ]);
    await refund(key, 9).expect(409);
    await refund(randomUUID(), 12.01).expect(400);
    expect(await db.getRepository(PaymentRefund).findBy({ paymentId })).toEqual(
      [expect.objectContaining({ amount: 8 })],
    );
    expect(
      await db
        .getRepository(Bill)
        .findOneByOrFail({ leaseId: f.id, category: BillCategory.RENT }),
    ).toMatchObject({ paidAmount: 13, status: BillStatus.PARTIAL });
  });

  it('跨月调租和水电改价后，更正已收两期的中间读数，按各期单价补差且不改实收', async () => {
    enterFixture(app, headers);
    const f = await fixture(date);
    const path = '/api/v1/staff/leases/' + f.id;
    const terms = {
      effectiveDate: now.add(1, 'month').add(5, 'day').format('YYYY-MM-DD'),
      rentAmount: 1200,
      waterUnitPrice: 6,
      powerUnitPrice: 1.2,
      reason: '跨月协商调整',
    };
    const effective = now.add(2, 'month').format('YYYY-MM-DD');
    const preview = await f.req
      .post(path + '/amendments/preview')
      .set(headers)
      .send(terms)
      .expect(200);
    expect(preview.body.data.effectiveDate).toBe(effective);
    await f.req
      .post(path + '/amendments')
      .set(headers)
      .send({ ...terms, expectedEffectiveDate: effective })
      .expect(204);
    const bills = db.getRepository(Bill);
    const engine = app.get(BillingEngineService);
    const periods = [
      {
        cycle: 1,
        rent: 1000,
        water: 10,
        power: 25,
        waterAmount: 40,
        powerAmount: 20,
      },
      {
        cycle: 2,
        rent: 1200,
        water: 30,
        power: 65,
        waterAmount: 120,
        powerAmount: 48,
      },
    ];
    const originals: Bill[] = [];
    for (const period of periods) {
      const horizon = now.add(period.cycle, 'month').toDate();
      await engine.billUpTo(f.id, { horizon });
      const where = {
        leaseId: f.id,
        billingCycleStart: horizon,
        source: BillSource.PERIODIC,
      };
      const rent = await bills.findOneByOrFail({ ...where, name: '房租' });
      expect(rent.totalAmount).toBe(period.rent);
      for (const [name, currentReading] of [
        ['水费', period.water],
        ['电费', period.power],
      ] as const) {
        const bill = await bills.findOneByOrFail({ ...where, name });
        await f.req
          .post('/api/v1/staff/bills/' + bill.id + '/utility-reading')
          .set(headers)
          .send({ currentReading })
          .expect(201);
      }
      await f.req
        .post(path + '/payments')
        .set(headers)
        .send({
          requestId: randomUUID(),
          amount: period.rent + period.waterAmount + period.powerAmount,
          method: 'CASH',
        })
        .expect(201);
      for (const [name, amount] of [
        ['水费', period.waterAmount],
        ['电费', period.powerAmount],
      ] as const) {
        const fee = await bills.findOneByOrFail({ ...where, name });
        expect(fee).toMatchObject({
          totalAmount: amount,
          paidAmount: amount,
          status: 'PAID',
        });
        originals.push(fee);
      }
    }
    const cash = () =>
      db.manager.find(Payment, {
        where: { leaseId: f.id },
        order: { id: 'ASC' },
      });
    const before = await cash();
    const readings = db.getRepository(MeterReading);
    for (const [old, value] of [
      [10, 8],
      [25, 30],
    ]) {
      const reading = await readings.findOneByOrFail({
        leaseId: f.id,
        value: old,
      });
      const correct = (n: number) =>
        f.req
          .patch('/api/v1/staff/meter-readings/' + reading.id)
          .set(headers)
          .send({ value: n, reason: '核对表盘' });
      await correct(99).expect(400);
      expect(await readings.findOneByOrFail({ id: reading.id })).toEqual(
        reading,
      );
      await correct(value).expect(200);
    }
    expect(
      (await engine.billUpTo(f.id, { horizon: now.add(2, 'month').toDate() }))
        .billIds,
    ).toEqual([]);
    const deltas = [-8, 4, 12, -6];
    for (const [index, fee] of originals.entries()) {
      expect(await bills.findOneByOrFail({ id: fee.id })).toEqual(fee);
      expect(await bills.findBy({ adjustsBillId: fee.id })).toMatchObject([
        { totalAmount: deltas[index] },
      ]);
    }
    expect(await cash()).toEqual(before);
  });

  it('作废首期租金必填原因，记录原单历史且仅回退所属租约的出账日', async () => {
    enterFixture(app, headers);
    const target = await fixture(date, 0);
    const other = await fixture(now.subtract(5, 'day').format('YYYY-MM-DD'), 0);
    const rent = await db.getRepository(Bill).findOneByOrFail({
      leaseId: target.id,
      category: BillCategory.RENT,
      source: BillSource.INITIAL,
    });
    const cursor = async (id: string) =>
      (await db.getRepository(Lease).findOneByOrFail({ id })).nextBillingDate;
    const before = await cursor(other.id);
    expect(before).toBeTruthy();
    expect(
      startOfDay(before!).isAfter(startOfDay(rent.billingCycleStart)),
    ).toBe(true);
    const path = `/api/v1/staff/bills/${rent.id}/void`;
    for (const input of [{}, { reason: '   ' }, { reason: '字'.repeat(501) }])
      await target.req.post(path).set(headers).send(input).expect(400);
    await target.req
      .post(path)
      .set(headers)
      .send({ reason: '  首期金额录错  ' })
      .expect(201);
    expect(
      await db
        .getRepository(BillAudit)
        .findBy({ billId: rent.id, action: 'VOID' }),
    ).toEqual([expect.objectContaining({ reason: '首期金额录错' })]);
    expect(startOfDay((await cursor(target.id))!).format('YYYY-MM-DD')).toBe(
      date,
    );
    expect(await cursor(other.id)).toEqual(before);
    expect(
      (await app.get(BillingEngineService).billUpTo(other.id)).billIds,
    ).toEqual([]);
  });

  it('重试作废水费仅补一单，重复点击不影响同周期电费', async () => {
    enterFixture(app, headers);
    const f = await fixture(date);
    await app
      .get(BillingEngineService)
      .billUpTo(f.id, { horizon: now.add(1, 'month').toDate() });
    const repo = db.getRepository(Bill);
    const period = { leaseId: f.id, source: BillSource.PERIODIC };
    const water = await repo.findOneByOrFail({
      ...period,
      meterType: MeterType.WATER,
    });
    const power = await repo.findOneByOrFail({
      ...period,
      meterType: MeterType.POWER,
    });
    const post = (bill: Bill, action: string) =>
      f.req.post('/api/v1/staff/bills/' + bill.id + '/' + action).set(headers);
    await post(water, 'utility-reading')
      .send({ currentReading: 10 })
      .expect(201);
    await post(power, 'utility-reading')
      .send({ currentReading: 5 })
      .expect(201);
    const before = await repo.findOneByOrFail({ id: power.id });
    await post(water, 'void').send({ reason: '核实水费重出' }).expect(201);
    await Promise.all(
      [1, 2].map(() => post(water, 'retry-billing').expect(201)),
    );
    const rows = await repo.findBy({ ...period, meterType: MeterType.WATER });
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.id === water.id)?.status).toBe('VOID');
    expect(rows.find((row) => row.id !== water.id)).toMatchObject({
      status: 'UNPAID',
      totalAmount: 40,
    });
    expect(
      await repo.findBy({ ...period, meterType: MeterType.POWER }),
    ).toEqual([before]);
  });

  it('水电各自补读数和结清，待抄表不阻塞租金出账，重出只补作废费用', async () => {
    enterFixture(app, headers);
    const f = await fixture(date, undefined, [{ name: '管理费', amount: 50 }]);
    const horizon = now.add(1, 'month').toDate();
    const engine = app.get(BillingEngineService);
    await engine.billUpTo(f.id, { horizon });
    const water = await db.getRepository(Bill).findOneByOrFail({
      leaseId: f.id,
      source: BillSource.PERIODIC,
      name: '水费',
    });
    const power = await db.getRepository(Bill).findOneByOrFail({
      leaseId: f.id,
      source: BillSource.PERIODIC,
      name: '电费',
    });
    const rent = await db.getRepository(Bill).findOneByOrFail({
      leaseId: f.id,
      source: BillSource.PERIODIC,
      category: BillCategory.RENT,
    });
    expect(water).toMatchObject({
      status: 'PENDING',
      totalAmount: null,
      confirmedAmount: null,
      meterType: MeterType.WATER,
    });
    await expect(
      db.getRepository(Bill).update(water.id, { totalAmount: 0 }),
    ).rejects.toMatchObject({ code: '23514' });
    await db.getRepository(Bill).update(water.id, { name: '更名后的用水费用' });
    expect(water.statementId).toBeNull();
    expect(rent.statementId).toBeTruthy();
    expect(power.status).toBe('PENDING');
    expect(rent).toMatchObject({ status: 'UNPAID', totalAmount: 1000 });
    const context = await f.req
      .get(`/api/v1/staff/bills/${water.id}/utility-reading`)
      .set(headers)
      .expect(200);
    expect(context.body.data).toMatchObject({
      meterType: 'WATER',
      previousReading: 0,
    });
    await f.req
      .post(`/api/v1/staff/bills/${water.id}/utility-reading`)
      .set(headers)
      .send({ currentReading: 10 })
      .expect(201);
    expect(
      await db.getRepository(Bill).findOneByOrFail({ id: water.id }),
    ).toMatchObject({ totalAmount: 40, status: 'UNPAID' });
    expect(
      await db.getRepository(Bill).findOneByOrFail({ id: power.id }),
    ).toMatchObject({
      totalAmount: null,
      confirmedAmount: null,
      meterType: 'POWER',
      status: 'PENDING',
    });
    await f.req
      .post(`/api/v1/staff/bills/${power.id}/utility-reading`)
      .set(headers)
      .send({ currentReading: 0 })
      .expect(201);
    expect(
      await db.getRepository(Bill).findOneByOrFail({ id: power.id }),
    ).toMatchObject({ totalAmount: 0, confirmedAmount: 0, status: 'PAID' });
    const confirmedWater = await db
      .getRepository(Bill)
      .findOneByOrFail({ id: water.id });
    expect(confirmedWater.statementId).toBeTruthy();
    expect(confirmedWater.statementId).not.toBe(rent.statementId);
    const statement = await f.req
      .get(`/api/v1/staff/bills/statements/${rent.statementId}`)
      .set(headers)
      .expect(200);
    expect(statement.body.data.totalAmount).toBe(1050);
    expect(statement.body.data.fees).toHaveLength(2);
    const reading = await db
      .getRepository(MeterReading)
      .findOneByOrFail({ leaseId: f.id, value: 10 });
    const correct = (value: number) =>
      f.req
        .patch(`/api/v1/staff/meter-readings/${reading.id}`)
        .set(headers)
        .send({ value, reason: '复核水表' })
        .expect(200);
    await correct(12);
    await correct(9);
    expect(
      await db.getRepository(Bill).findOneByOrFail({ id: water.id }),
    ).toMatchObject({
      totalAmount: 40,
      issuedAmount: 40,
      statementId: confirmedWater.statementId,
    });
    const corrections = await db
      .getRepository(Bill)
      .findBy({ adjustsBillId: water.id });
    expect(
      corrections.map((row) => row.totalAmount).sort((a, b) => a! - b!),
    ).toEqual([-12, 8]);
    expect(new Set(corrections.map((row) => row.statementId)).size).toBe(2);

    expect((await engine.billUpTo(f.id, { horizon })).billIds).toEqual([]);
    const fee = await db.getRepository(Bill).findOneByOrFail({
      leaseId: f.id,
      source: BillSource.PERIODIC,
      name: '管理费',
    });
    await f.req
      .post(`/api/v1/staff/bills/${fee.id}/void`)
      .set(headers)
      .send({ reason: '重出管理费' })
      .expect(201);
    const recreated = await engine.billUpTo(f.id, { horizon });
    expect(recreated.billIds).toHaveLength(1);
    expect(recreated.billIds).not.toContain(fee.id);
    expect(
      await db.getRepository(Bill).findOneByOrFail({ id: rent.id }),
    ).toMatchObject({ totalAmount: 1000 });
    expect(
      await db.getRepository(Bill).countBy({
        leaseId: f.id,
        source: BillSource.PERIODIC,
        category: BillCategory.RENT,
      }),
    ).toBe(1);
  });

  it('同次批量补录的水电共用新账单，失败项不影响已确认费用', async () => {
    enterFixture(app, headers);
    const f = await fixture(date);
    await app
      .get(BillingEngineService)
      .billUpTo(f.id, { horizon: now.add(1, 'month').toDate() });
    const repo = db.getRepository(Bill);
    const pending = await repo.findBy({
      leaseId: f.id,
      status: BillStatus.PENDING,
    });
    expect(pending).toHaveLength(2);
    const invalid = randomUUID();
    const response = await f.req
      .post('/api/v1/staff/bills/utility-readings/batch')
      .set(headers)
      .send({
        items: [
          ...pending.map((fee) => ({ billId: fee.id, currentReading: 10 })),
          { billId: invalid, currentReading: 5 },
        ],
      })
      .expect(201);
    expect(
      response.body.data.map((r: { success: boolean }) => r.success),
    ).toEqual([true, true, false]);
    const issued = await repo.findBy({ id: In(pending.map((fee) => fee.id)) });
    expect(issued[0].statementId).toBeTruthy();
    expect(issued[0].statementId).toEqual(issued[1].statementId);
    const detail = await f.req
      .get(`/api/v1/staff/bills/statements/${issued[0].statementId}`)
      .set(headers)
      .expect(200);
    expect(detail.body.data.totalAmount).toBe(48);
    expect(detail.body.data.fees).toHaveLength(2);
  });

  it('合同内附加费随租金存储及出账，变更不改写历史账单', async () => {
    enterFixture(app, headers);
    await switchToNewApartment(app, headers);
    const catalog = '/api/v1/staff/fee-types';
    const api = request(app.getHttpServer());
    const custom = await api
      .post(catalog)
      .set(headers)
      .send({ name: '其他附加费' })
      .expect(201);
    await api
      .post(catalog)
      .set(headers)
      .send({ name: '其他附加费' })
      .expect(409);
    const fees = [
      { name: '管理费', amount: 50 },
      { name: '卫生费', amount: 30 },
      { name: '其他附加费', amount: 7 },
    ];
    const f = await createPaidLease(app, headers, {
      startDate: date,
      fees,
      currentApartment: true,
    });
    await api
      .patch(`${catalog}/${custom.body.data.id}`)
      .set(headers)
      .send({ name: '新类型名' })
      .expect(200);
    await api
      .delete(`${catalog}/${custom.body.data.id}`)
      .set(headers)
      .expect(200);
    await api
      .post(`/api/v1/staff/leases/${f.id}/renew`)
      .set(headers)
      .send({
        endDate: now.add(2, 'year').format('YYYY-MM-DD'),
        fees: [{ name: '未配置', amount: 1 }],
      })
      .expect(400)
      .expect(/请选择已配置的租约附加费类型/);
    const detail = await f.req
      .get(`/api/v1/staff/leases/${f.id}`)
      .set(headers)
      .expect(200);
    expect(detail.body.data).not.toHaveProperty('managementFee');
    expect(detail.body.data.fees).toEqual(
      expect.arrayContaining(fees.map((fee) => expect.objectContaining(fee))),
    );
    const bill = await db.getRepository(Bill).findOneOrFail({
      where: { leaseId: f.id, source: BillSource.INITIAL },
    });
    const feeBills = await db
      .getRepository(Bill)
      .findBy({ leaseId: f.id, category: BillCategory.FEE });
    expect(feeBills).toEqual(
      expect.arrayContaining(
        fees.map((fee) =>
          expect.objectContaining({ name: fee.name, totalAmount: fee.amount }),
        ),
      ),
    );
    const total = bill.totalAmount;
    await f.req
      .patch(`/api/v1/staff/leases/${f.id}`)
      .set(headers)
      .send({ fees: [{ name: '网费', amount: 20 }] })
      .expect(404);
    expect(await db.getRepository(LeaseFee).findBy({ leaseId: f.id })).toEqual(
      expect.arrayContaining(fees.map((fee) => expect.objectContaining(fee))),
    );
    expect(
      (await db.getRepository(Bill).findOneByOrFail({ id: bill.id }))
        .totalAmount,
    ).toBe(total);
    await f.req
      .post(`/api/v1/staff/leases/${f.id}/renew`)
      .set(headers)
      .send({ endDate: now.add(2, 'year').format('YYYY-MM-DD'), fees: [] })
      .expect(201);
    expect(await db.getRepository(LeaseFee).findBy({ leaseId: f.id })).toEqual(
      [],
    );
  });

  it('网费从合同外开通，旧合同已约定的网费不能再收一次', async () => {
    enterFixture(app, headers);
    const f = await fixture(date);
    const types = await f.req
      .get('/api/v1/staff/fee-types')
      .set(headers)
      .expect(200);
    expect(types.body.data).not.toContainEqual(
      expect.objectContaining({ name: '网费' }),
    );
    await f.req
      .post('/api/v1/staff/fee-types')
      .set(headers)
      .send({ name: '宽带费' })
      .expect(400);
    await f.req
      .post(`/api/v1/staff/leases/${f.id}/renew`)
      .set(headers)
      .send({
        endDate: now.add(2, 'year').format('YYYY-MM-DD'),
        fees: [{ name: '网费', amount: 30 }],
      })
      .expect(400)
      .expect(/合同外费用/);
    await db
      .getRepository(LeaseFee)
      .save({ leaseId: f.id, name: '网络费', amount: 30 });
    await f.req
      .post(`${f.path}/recurring`)
      .set(headers)
      .send({ name: '网费', monthlyAmount: 30, startDate: date })
      .expect(400)
      .expect(/合同条款/);
  });

  it('旧季付合同续签按月继承租金和附加费，保留已收房租', async () => {
    enterFixture(app, headers);
    const f = await createPaidLease(app, headers, {
      startDate: date,
      rentCycle: 'QUARTERLY',
      fees: [{ name: '卫生费', amount: 90 }],
    });
    const original = await db.getRepository(Bill).findOneByOrFail({
      leaseId: f.id,
      category: BillCategory.RENT,
    });
    await f.req
      .post(`/api/v1/staff/leases/${f.id}/renew`)
      .set(headers)
      .send({ endDate: now.add(2, 'year').format('YYYY-MM-DD') })
      .expect(201);
    expect(
      await db.getRepository(Lease).findOneByOrFail({ id: f.id }),
    ).toMatchObject({
      rentCycle: 'MONTHLY',
      rentAmount: 333.33,
    });
    expect(
      await db
        .getRepository(LeaseFee)
        .findOneByOrFail({ leaseId: f.id, name: '卫生费' }),
    ).toMatchObject({ amount: 30 });
    expect(
      await db.getRepository(Bill).findOneByOrFail({ id: original.id }),
    ).toEqual(original);
  });

  it('已收季度网费转换为月费，覆盖期内可停用、重开，覆盖期后随季度租金出账', async () => {
    enterFixture(app, headers);
    const f = await createPaidLease(app, headers, {
      startDate: date,
      rentCycle: 'QUARTERLY',
      fees: [{ name: '卫生费', amount: 90 }],
    });
    const feeRepo = db.getRepository(LeaseFee);
    const billRepo = db.getRepository(Bill);
    await feeRepo.update({ leaseId: f.id, name: '卫生费' }, { name: '网络费' });
    await billRepo.update(
      { leaseId: f.id, name: '卫生费' },
      { name: '网络费' },
    );
    const original = await billRepo.findOneByOrFail({
      leaseId: f.id,
      name: '网络费',
    });
    // 复原已完成历史转换的接续状态，保留原季度已收账单。
    await db.transaction(async (manager) => {
      await manager.softDelete(LeaseFee, { leaseId: f.id });
      await manager.insert(LeaseCharge, {
        leaseId: f.id,
        name: '网费',
        monthlyAmount: 30,
        prepaidThrough: String(original.periodEnd),
        startDate: date,
        nextMonth: 0,
      });
    });
    const service = await db
      .getRepository(LeaseCharge)
      .findOneByOrFail({ leaseId: f.id, name: '网费' });
    expect(service).toMatchObject({
      monthlyAmount: 30,
      prepaidThrough: original.periodEnd,
    });
    expect(await feeRepo.countBy({ leaseId: f.id })).toBe(0);
    await f.req
      .post(`${f.path}/recurring/${service.id}/stop`)
      .set(headers)
      .send({ stopDate: date })
      .expect(201);
    await f.req
      .post(`${f.path}/recurring`)
      .set(headers)
      .send({
        name: '网费',
        monthlyAmount: 30,
        startDate: now.add(1, 'day').format('YYYY-MM-DD'),
      })
      .expect(201);
    const engine = app.get(BillingEngineService);
    await engine.billUpTo(f.id, {
      horizon: startOfDay(original.periodEnd).subtract(8, 'day').toDate(),
    });
    expect(
      await billRepo.countBy({ leaseId: f.id, source: BillSource.EXTRA }),
    ).toBe(0);
    await engine.billUpTo(f.id, {
      horizon: startOfDay(original.periodEnd).add(1, 'day').toDate(),
    });
    expect(
      await billRepo.findBy({ leaseId: f.id, source: BillSource.EXTRA }),
    ).toEqual([
      expect.objectContaining({
        name: '网费',
        totalAmount: 90,
        periodStart: now.add(3, 'month').format('YYYY-MM-DD'),
      }),
    ]);
    expect(await billRepo.findOneByOrFail({ id: original.id })).toEqual(
      original,
    );
  });

  it.each(['QUARTERLY', 'YEARLY'] as const)(
    '%s 租约按原周期出账，跳过首段并支持预约取消、停用及重开',
    async (rentCycle) => {
      enterFixture(app, headers);
      const f = await createPaidLease(app, headers, {
        startDate: date,
        rentCycle,
      });
      const cycle = rentCycle === 'QUARTERLY' ? 3 : 12;
      await db
        .getRepository(Lease)
        .update(f.id, { endDate: now.add(4, 'year').toDate() });
      const month = (n: number, day = 0) => now.add(n, 'month').add(day, 'day');
      const open = (start: string) =>
        f.req
          .post(`${f.path}/recurring`)
          .set(headers)
          .send({ name: '网费', monthlyAmount: 30, startDate: start });
      const until = (n: number, day = 0) =>
        app
          .get(BillingEngineService)
          .billUpTo(f.id, { horizon: month(n, day).toDate() });
      const bills = () =>
        db
          .getRepository(Bill)
          .findBy({ leaseId: f.id, source: BillSource.EXTRA, name: '网费' });
      const scheduledStart = month(1, 3).format('YYYY-MM-DD');
      const reservation = await open(scheduledStart).expect(201);
      await f.req
        .post(`${f.path}/recurring/${reservation.body.data.id}/stop`)
        .set(headers)
        .send({ stopDate: date })
        .expect(201);
      const results = await Promise.all([
        open(scheduledStart),
        open(scheduledStart),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 400]);
      const charge = results.find((r) => r.status === 201)!.body.data;
      await f.req
        .post(`${f.path}/recurring/${charge.id}/stop`)
        .set(headers)
        .send({ stopDate: month(2, 5).format('YYYY-MM-DD') })
        .expect(201);
      await until(1, 2);
      expect(await bills()).toHaveLength(0);
      await until(2, 6);
      expect(await bills()).toHaveLength(0);
      await open(month(cycle).format('YYYY-MM-DD')).expect(201);
      await until(cycle);
      await until(cycle);
      const rent = await db.getRepository(Bill).findOneByOrFail({
        leaseId: f.id,
        category: BillCategory.RENT,
        billingCycleStart: month(cycle).toDate(),
      });
      expect(await bills()).toMatchObject([
        {
          statementId: rent.statementId,
          dueDate: rent.dueDate,
          periodStart: rent.periodStart,
          periodEnd: rent.periodEnd,
          totalAmount: 30 * cycle,
        },
      ]);
    },
  );

  it('抄表历史跨年时包含两端月份，排除前后相邻月份', async () => {
    enterFixture(app, headers);
    const f = await fixture(date);
    const repo = db.getRepository(MeterReading);
    const { meterId } = await repo.findOneByOrFail({ leaseId: f.id });
    const months = ['2023-11', '2023-12', '2024-01', '2024-02'];
    await repo.insert(
      months.map((month, value) => ({
        meterId,
        leaseId: f.id,
        month: new Date(month + '-01'),
        value,
      })),
    );
    const result = await f.req
      .get('/api/v1/staff/meter-readings')
      .query({ leaseId: f.id, startMonth: '2023-12', endMonth: '2024-01' })
      .set(headers)
      .expect(200);
    expect(
      result.body.data.items.map((item: { month: string }) => item.month),
    ).toEqual(['2024-01-01', '2023-12-01']);
  });

  it('按租约查询历史抄表读数，不混入其他租约', async () => {
    enterFixture(app, headers);
    const f = await fixture(date);
    const other = await fixture(date);
    const result = await f.req
      .get('/api/v1/staff/meter-readings')
      .query({ leaseId: f.id })
      .set(headers)
      .expect(200);
    expect(result.body.data.total).toBe(2);
    expect(result.body.data.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ leaseId: f.id, meterType: 'WATER' }),
        expect.objectContaining({ leaseId: f.id, meterType: 'POWER' }),
      ]),
    );
    expect(
      result.body.data.items.some(
        (item: { leaseId: string }) => item.leaseId === other.id,
      ),
    ).toBe(false);
  });

  it('账期中途开通只从下一完整账期收费；零头可手动收取指定金额', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const repo = db.getRepository(Bill);
    const fees = { leaseId: f.id, source: BillSource.EXTRA };
    await f.req
      .post(`${f.path}/recurring`)
      .set(headers)
      .send({ name: '网费', monthlyAmount: 30, startDate: date })
      .expect(201);
    expect(await repo.countBy(fees)).toBe(0);
    await f.req
      .post(`${f.path}/incidental`)
      .set(headers)
      .send({
        name: '网费零头',
        amount: 8.5,
        date,
        method: 'CASH',
        requestId: randomUUID(),
      })
      .expect(201);
    const lease = await db.getRepository(Lease).findOneByOrFail({ id: f.id });
    const issue = () =>
      app.get(BillingEngineService).billUpTo(f.id, {
        horizon: startOfDay(lease.startDate)
          .add(1, 'month')
          .subtract(1, 'day')
          .toDate(),
      });
    await issue();
    await issue();
    const rent = await repo.findOneByOrFail({
      leaseId: f.id,
      source: BillSource.PERIODIC,
      category: BillCategory.RENT,
    });
    expect(await repo.findBy(fees)).toHaveLength(2);
    expect(await repo.findOneByOrFail({ ...fees, name: '网费' })).toMatchObject(
      {
        totalAmount: 30,
        paidAmount: 0,
        periodStart: rent.periodStart,
        periodEnd: rent.periodEnd,
        billingDate: rent.billingDate,
        dueDate: rent.dueDate,
        statementId: rent.statementId,
      },
    );
    expect(
      await repo.findOneByOrFail({ ...fees, name: '网费零头' }),
    ).toMatchObject({ totalAmount: 8.5, paidAmount: 8.5 });
  });

  it('发放和退还手填数量、押金总额，重试不重复记账', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const operatingReceipts = async () => {
      const result = await f.req
        .get('/api/v1/staff/ledger/apartments/' + f.apartmentId)
        .set(headers)
        .query({ period: date.slice(0, 7) })
        .expect(200);
      return result.body.data.received;
    };
    const receiptsBeforeKeys = await operatingReceipts();
    const issueRequest = {
      quantity: 3,
      amount: 151,
      method: 'CASH',
      note: '本次交付',
      requestId: randomUUID(),
    };
    await f.req
      .post(`${f.path}/keys`)
      .set(headers)
      .send(issueRequest)
      .expect(201);
    await f.req
      .post(`${f.path}/keys`)
      .set(headers)
      .send(issueRequest)
      .expect(201);
    const returned = {
      quantity: 1,
      amount: 40,
      method: 'CASH',
      note: '实际退40元',
      requestId: randomUUID(),
    };
    expect(await operatingReceipts()).toBe(receiptsBeforeKeys);
    await f.req
      .post(`${f.path}/keys/return`)
      .set(headers)
      .send(returned)
      .expect(201);
    await f.req
      .post(`${f.path}/keys/return`)
      .set(headers)
      .send(returned)
      .expect(201);
    await f.req
      .post(`${f.path}/keys/return`)
      .set(headers)
      .send({ quantity: 1, amount: 0, requestId: randomUUID() })
      .expect(201);
    const chargeSummary = await f.req.get(f.path).set(headers).expect(200);
    expect(chargeSummary.body.data).toMatchObject({
      keyHolding: 1,
      keyDepositBalance: 111,
    });
    expect(chargeSummary.body.data.keyRecords).toHaveLength(3);
    expect(await operatingReceipts()).toBe(receiptsBeforeKeys);
    expect(chargeSummary.body.data.keyRecords).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: 'RETURN',
          quantity: 1,
          amount: 40,
          method: 'CASH',
          note: '实际退40元',
        }),
        expect.objectContaining({ action: 'RETURN', quantity: 1, amount: 0 }),
      ]),
    );
    const deposit = await db
      .getRepository(Deposit)
      .findOneByOrFail({ leaseId: f.id, type: 'KEY' as never });
    expect(chargeSummary.body.data.keyRecords).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: expect.any(String),
          depositId: deposit.id,
          quantity: 3,
          amount: 151,
        }),
      ]),
    );
    expect(deposit).toMatchObject({
      paidAmount: 151,
      refundedAmount: 40,
      deductedAmount: 0,
    });
    await f.req
      .post(`${f.path}/keys/return`)
      .set(headers)
      .send({ quantity: 2, amount: 0, requestId: randomUUID() })
      .expect(400);
    await f.req
      .post(`${f.path}/keys/return`)
      .set(headers)
      .send({
        quantity: 0,
        amount: 112,
        method: 'CASH',
        requestId: randomUUID(),
      })
      .expect(400);
    await f.req
      .post(`${f.path}/keys`)
      .set(headers)
      .send({ ...issueRequest, amount: 200 })
      .expect(400);
  });

  it('已结清单锁定原额，补收和退款独立开单、重放幂等并保留双向关联', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const original = await db
      .getRepository(Bill)
      .findOneByOrFail({ leaseId: f.id, category: BillCategory.RENT });
    expect(original.status).toBe('PAID');
    expect(original.amountLockedAt).toBeInstanceOf(Date);
    await f.req
      .post(`/api/v1/staff/bills/${original.id}/adjustments`)
      .set(headers)
      .send({ revision: original.revision, amount: 800, reason: '更正费用' })
      .expect(404);
    const input = {
      requestId: randomUUID(),
      revision: original.revision,
      type: 'SUPPLEMENT',
      amount: 200,
      reason: '补收差额',
    };
    const path = `/api/v1/staff/bills/${original.id}/differences`;
    const [first, replay] = await Promise.all([
      f.req.post(path).set(headers).send(input).expect(201),
      f.req.post(path).set(headers).send(input).expect(201),
    ]);
    expect(replay.body.data.id).toBe(first.body.data.id);
    const supplementId = first.body.data.id as string;
    expect(first.body.data).toMatchObject({
      adjustsBillId: original.id,
      adjustmentType: 'SUPPLEMENT',
      totalAmount: 200,
      paidAmount: 0,
      status: 'UNPAID',
    });
    await f.req
      .post(path)
      .set(headers)
      .send({ ...input, amount: 300 })
      .expect(409);
    await f.req
      .post(`/api/v1/staff/bills/${supplementId}/adjustments`)
      .set(headers)
      .send({ revision: 0, amount: 300, reason: '改差额' })
      .expect(404);
    await f.req
      .post(`/api/v1/staff/leases/${f.id}/payments`)
      .set(headers)
      .send({
        requestId: randomUUID(),
        statementIds: [first.body.data.statementId],
        amount: 200,
        method: 'CASH',
      })
      .expect(201);
    const credit = await f.req
      .post(path)
      .set(headers)
      .send({
        ...input,
        requestId: randomUUID(),
        type: 'REFUND',
        amount: 150,
        reason: '费用退还',
      })
      .expect(201);
    const creditId = credit.body.data.id as string;
    expect(credit.body.data).toMatchObject({
      totalAmount: -150,
      status: 'REFUND_PENDING',
      paidAmount: 0,
    });
    await f.req
      .post(`/api/v1/staff/bills/${creditId}/refunds`)
      .set(headers)
      .send({ requestId: randomUUID(), amount: 50, method: 'CASH' })
      .expect(201);
    const partial = await f.req
      .get(`/api/v1/staff/bills/${creditId}`)
      .set(headers)
      .expect(200);
    expect(partial.body.data).toMatchObject({
      paidAmount: -50,
      refundAvailable: 100,
      status: 'REFUND_PENDING',
      originalBill: { id: original.id },
    });
    await f.req
      .post(`/api/v1/staff/bills/${creditId}/refunds`)
      .set(headers)
      .send({ requestId: randomUUID(), amount: 101, method: 'CASH' })
      .expect(400);
    await f.req
      .post(`/api/v1/staff/bills/${creditId}/refunds`)
      .set(headers)
      .send({ requestId: randomUUID(), amount: 100, method: 'CASH' })
      .expect(201);
    expect(
      await db.getRepository(Bill).findOneByOrFail({ id: creditId }),
    ).toMatchObject({ status: 'PAID', paidAmount: -150 });
    expect(
      await db.getRepository(Bill).findOneByOrFail({ id: original.id }),
    ).toEqual(original);
    const detail = await f.req
      .get(`/api/v1/staff/bills/${original.id}`)
      .set(headers)
      .expect(200);
    expect(
      detail.body.data.adjustmentBills.map((item: { id: string }) => item.id),
    ).toEqual(expect.arrayContaining([supplementId, creditId]));
    const history = await f.req
      .get(`/api/v1/staff/bills/${original.id}/history`)
      .set(headers)
      .expect(200);
    expect(
      history.body.data.filter(
        (item: { action: string }) => item.action === 'DIFFERENCE_CREATED',
      ),
    ).toHaveLength(2);
  });

  it('减免与退款共用原单实收额度，拒绝超额和无效输入，未退差额单可作废重开', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const original = await db
      .getRepository(Bill)
      .findOneByOrFail({ leaseId: f.id, category: BillCategory.RENT });
    const path = `/api/v1/staff/bills/${original.id}/differences`;
    const input = {
      requestId: randomUUID(),
      revision: original.revision,
      type: 'REDUCTION',
      amount: 800,
      reason: '协商减免',
    };
    const reduction = await f.req
      .post(path)
      .set(headers)
      .send(input)
      .expect(201);
    expect(reduction.body.data).toMatchObject({
      totalAmount: -800,
      adjustmentType: 'REDUCTION',
      status: 'REFUND_PENDING',
    });
    await f.req
      .post(path)
      .set(headers)
      .send({ ...input, requestId: randomUUID(), type: 'REFUND', amount: 201 })
      .expect(400);
    await f.req
      .post(path)
      .set(headers)
      .send({ ...input, requestId: randomUUID(), amount: 0 })
      .expect(400);
    await f.req
      .post(path)
      .set(headers)
      .send({ ...input, requestId: randomUUID(), amount: 1.001 })
      .expect(400);
    await f.req
      .post(path)
      .set(headers)
      .send({ ...input, requestId: randomUUID(), reason: ' ' })
      .expect(400);
    await f.req
      .post(path)
      .set(headers)
      .send({
        ...input,
        requestId: randomUUID(),
        revision: original.revision + 1,
      })
      .expect(409);
    await f.req
      .post(`/api/v1/staff/bills/${reduction.body.data.id}/void`)
      .set(headers)
      .send({ reason: '重新核对减免金额' })
      .expect(201);
    await f.req
      .post(path)
      .set(headers)
      .send({ ...input, requestId: randomUUID(), amount: 1000 })
      .expect(201);
    const deposit = await db
      .getRepository(Bill)
      .findOneByOrFail({ leaseId: f.id, category: BillCategory.DEPOSIT });
    await f.req
      .post(`/api/v1/staff/bills/${deposit.id}/differences`)
      .set(headers)
      .send({
        ...input,
        requestId: randomUUID(),
        revision: deposit.revision,
        amount: 1,
      })
      .expect(400);
  });

  it('收款时已减免的金额不会变成可退现金，未结清单不能开差额单', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const fee = await createUnpaidFee(app, f.id, '服务费', 100);
    const id = fee.id;
    const path = `/api/v1/staff/bills/${id}/differences`;
    const input = {
      requestId: randomUUID(),
      revision: fee.revision,
      type: 'REFUND',
      amount: 100,
      reason: '服务取消',
    };
    await f.req.post(path).set(headers).send(input).expect(400);
    await f.req
      .post(path)
      .set(headers)
      .send({
        ...input,
        requestId: randomUUID(),
        type: 'REDUCTION',
        amount: 30,
      })
      .expect(201);
    await f.req
      .post(`/api/v1/staff/leases/${f.id}/payments`)
      .set(headers)
      .send({
        requestId: randomUUID(),
        statementIds: [fee.statementId],
        amount: 70,
        method: 'CASH',
      })
      .expect(201);
    const refreshed = await db.getRepository(Bill).findOneByOrFail({ id });
    const refund = { ...input, revision: refreshed.revision };
    await f.req.post(path).set(headers).send(refund).expect(400);
    const over = await f.req
      .post(path)
      .set(headers)
      .send({ ...refund, amount: 70.01 })
      .expect(400);
    expect(over.body.message).toContain('可用额度 ¥70.00');
    await f.req
      .post(path)
      .set(headers)
      .send({ ...refund, amount: 70 })
      .expect(201);
    const differences = await db
      .getRepository(Bill)
      .findBy({ adjustsBillId: id });
    expect(
      differences
        .map((b) => b.totalAmount)
        .sort((a, b) => Number(a) - Number(b)),
    ).toEqual([-70, -30]);
    const original = await db.getRepository(Bill).findOneByOrFail({ id });
    const excess = await f.req
      .post(path)
      .set(headers)
      .send({
        ...refund,
        requestId: randomUUID(),
        revision: original.revision,
        amount: 0.01,
      })
      .expect(400);
    expect(excess.body.message).toContain('可用额度 ¥0.00');
    const credit = differences.find((b) => b.totalAmount === -70)!;
    const pay = { requestId: randomUUID(), amount: 70, method: 'CASH' };
    for (let attempt = 0; attempt < 2; attempt++)
      await f.req
        .post('/api/v1/staff/bills/' + credit.id + '/refunds')
        .set(headers)
        .send(pay)
        .expect(201);
    expect(
      await db.manager.findBy(Payment, { billId: credit.id }),
    ).toMatchObject([{ amount: -70 }]);
    const detail = await f.req
      .get('/api/v1/staff/bills/' + credit.id)
      .set(headers)
      .expect(200);
    expect(detail.body.data).toMatchObject({
      paidAmount: -70,
      refundAvailable: 0,
    });
    await f.req
      .post(path)
      .send({ ...input, requestId: randomUUID(), amount: 1 })
      .expect(401);
  });

  it('结清后冲正仍锁金额，水电重算和读数补录不能改写已结清单', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const bill = await db.getRepository(Bill).findOneOrFail({
      where: { leaseId: f.id, category: BillCategory.RENT },
      relations: { allocations: { payment: true } },
    });
    const paymentId = bill.allocations[0].paymentId;
    await f.req
      .post(`/api/v1/staff/payments/${paymentId}/reverse`)
      .set(headers)
      .send({ note: '收款登记错误' })
      .expect(201);
    const reopened = await db
      .getRepository(Bill)
      .findOneByOrFail({ id: bill.id });
    expect(reopened.amountLockedAt).toEqual(bill.amountLockedAt);
    expect(reopened.status).toBe('UNPAID');
    await f.req
      .post(`/api/v1/staff/bills/${bill.id}/adjustments`)
      .set(headers)
      .send({ revision: reopened.revision, amount: 800, reason: '改原额' })
      .expect(404);
    const utility = await db.getRepository(Bill).save({
      leaseId: f.id,
      ref: `UTILITY-${randomUUID()}`,
      source: BillSource.PERIODIC,
      name: '水费',
      category: BillCategory.UTILITY,
      meterType: MeterType.WATER,
      status: BillStatus.PAID,
      billingCycleStart: bill.billingCycleStart,
      periodStart: bill.periodStart,
      periodEnd: bill.periodEnd,
      billingDate: bill.billingDate,
      dueDate: bill.dueDate,
      totalAmount: 0,
      confirmedAmount: 0,
      paidAmount: 0,
      amountLockedAt: new Date(),
    });
    await f.req
      .post(`/api/v1/staff/bills/${utility.id}/retry-billing`)
      .set(headers)
      .expect(400);
    await f.req
      .post(`/api/v1/staff/bills/${utility.id}/utility-reading`)
      .set(headers)
      .send({ currentReading: 20 })
      .expect(400);
  });

  it('零押金发放和退还保留记录，不产生虚构收退款', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    await f.req
      .post(`${f.path}/keys`)
      .set(headers)
      .send({ quantity: 2, amount: 0, requestId: randomUUID() })
      .expect(201);
    await f.req
      .post(`${f.path}/keys/return`)
      .set(headers)
      .send({ quantity: 2, amount: 0, requestId: randomUUID() })
      .expect(201);
    const chargeSummary = await f.req.get(f.path).set(headers).expect(200);
    expect(chargeSummary.body.data).toMatchObject({
      keyHolding: 0,
      keyDepositBalance: 0,
    });
    expect(chargeSummary.body.data.keyRecords).toHaveLength(2);
    expect(await db.getRepository(Bill).countBy({ leaseId: f.id })).toBe(2);
    await f.req
      .post(`${f.path}/keys/return`)
      .set(headers)
      .send({ quantity: 0, amount: 0, requestId: randomUUID() })
      .expect(400);
  });

  it.each(['账单', '租约'])(
    '%s 入口拒绝将押金抵扣登记为实收',
    async (target) => {
      enterFixture(app, headers);
      const f = await fixture(date, 1, [{ name: '管理费', amount: 50 }]);
      const fee = await db
        .getRepository(Bill)
        .findOneByOrFail({ leaseId: f.id, name: '管理费' });
      const path = target === '账单' ? `bills/${fee.id}` : `leases/${f.id}`;
      const requestId = randomUUID();
      await f.req
        .post(`/api/v1/staff/${path}/payments`)
        .set(headers)
        .send({ requestId, amount: 10, method: 'DEPOSIT_DEDUCT' })
        .expect(target === '账单' ? 404 : 400);
      expect(await db.getRepository(Payment).countBy({ requestId })).toBe(0);
      expect(
        (await db.getRepository(Bill).findOneByOrFail({ id: fee.id }))
          .paidAmount,
      ).toBe(fee.paidAmount);
    },
  );

  async function startCheckout(
    f: Awaited<ReturnType<typeof fixture>>,
    terminationReason = 'MUTUAL',
  ) {
    const planPath = `/api/v1/staff/leases/${f.id}/checkout-plan`;
    await f.req
      .post(planPath)
      .set(headers)
      .send({ terminateDate: date, terminationReason })
      .expect(201);
    return `${planPath}/settle`;
  }

  it('季付退租以本期已住天数试算并入账，剩余天数不计租', async () => {
    enterFixture(app, headers);
    const start = now.subtract(40, 'day');
    const startDate = start.format('YYYY-MM-DD');
    const lease = await createPaidLease(app, headers, {
      startDate,
      rentCycle: 'QUARTERLY',
    });
    const settle = await startCheckout(lease);
    const detail = await lease.req
      .get(`/api/v1/staff/leases/${lease.id}`)
      .set(headers)
      .expect(200);
    expect(detail.body.data.checkoutRentPeriod).toEqual({
      startDate,
      occupiedDays: 41,
      remainingDays: start.add(3, 'month').diff(now, 'day') - 1,
    });
    const input = {
      rentSettlementMode: 'DAILY',
      dailyRent: 20,
      finalWaterReading: 0,
      finalPowerReading: 0,
    };
    const quote = await lease.req
      .post(settle.replace(/settle$/, 'payment-quote'))
      .set(headers)
      .send(input)
      .expect(201);
    expect(quote.body.data.netAmount).toBe(-1180);
    const result = await lease.req
      .post(settle)
      .set(headers)
      .send({ ...input, expectedNetAmount: -1180, refundMethod: 'CASH' })
      .expect(201);
    expect(result.body.data).toMatchObject({
      dailyRentDays: 41,
      rentAdjustmentAmount: -180,
      settlementNetAmount: -1180,
    });
  });

  it.each([
    {
      terminationReason: 'TENANT',
      tenantPenaltyAmount: 1000,
      landlordCompensationAmount: 0,
      settlementNetAmount: 0,
    },
    {
      terminationReason: 'LANDLORD',
      tenantPenaltyAmount: 0,
      landlordCompensationAmount: 1000,
      settlementNetAmount: -2000,
    },
    {
      terminationReason: 'MUTUAL',
      tenantPenaltyAmount: 0,
      landlordCompensationAmount: 0,
      settlementNetAmount: -1000,
    },
  ])(
    '提前退租 $terminationReason：押金与责任分项结清，实际收付等于净额',
    async (expected) => {
      enterFixture(app, headers);
      const f = await fixture();
      await f.req
        .post(`/api/v1/staff/leases/${f.id}/checkout-plan`)
        .set(headers)
        .send({ terminateDate: date })
        .expect(400);
      expect(await db.getRepository(Checkout).countBy({ leaseId: f.id })).toBe(
        0,
      );
      const settlePath = await startCheckout(f, expected.terminationReason);
      const result = await f.req
        .post(settlePath)
        .set(headers)
        .send({
          finalWaterReading: 0,
          finalPowerReading: 0,
          ...(expected.settlementNetAmount < 0 && { refundMethod: 'CASH' }),
        })
        .expect(201);
      expect(result.body.data).toMatchObject({
        ...expected,
        isEarly: true,
        depositReturnedAmount: 1000,
      });
      expect(
        await db.getRepository(Settlement).findOneByOrFail({ leaseId: f.id }),
      ).toMatchObject({ ...expected, isEarly: true, depositAppliedAmount: 0 });
      const fees = await db
        .getRepository(Bill)
        .findBy({ leaseId: f.id, source: BillSource.SETTLEMENT });
      const deposit = fees.find(
        (bill) => bill.category === BillCategory.DEPOSIT,
      );
      expect(deposit).toMatchObject({
        totalAmount: -1000,
        settlementOffsetAmount: 0 - expected.tenantPenaltyAmount,
      });
      expect(fees.every((bill) => bill.status === BillStatus.PAID)).toBe(true);
      expect(
        fees.reduce((sum, bill) => sum + bill.settlementOffsetAmount, 0),
      ).toBe(0);
      const cash = await db
        .getRepository(Payment)
        .findBy({ billId: In(fees.map((bill) => bill.id)) });
      expect(cash.reduce((sum, payment) => sum + payment.amount, 0)).toBe(
        expected.settlementNetAmount,
      );
      if (expected.settlementNetAmount === 0) expect(cash).toHaveLength(0);
    },
  );

  it.each([250, 280])(
    '退租应补收 250 元，少收可重试，实际收 %i 元时超额记预付款',
    async (actualAmount) => {
      enterFixture(app, headers);
      const f = await fixture();
      const settlePath = await startCheckout(f);
      const inspection = {
        finalWaterReading: 0,
        finalPowerReading: 0,
        damageDeduction: 1250,
      };
      const quotePath = settlePath.replace(/settle$/, 'payment-quote');
      const quote = await f.req
        .post(quotePath)
        .set(headers)
        .send(inspection)
        .expect(201);
      expect(quote.body.data).toMatchObject({
        netAmount: 250,
        items: expect.arrayContaining([
          expect.objectContaining({ amount: 1250 }),
          expect.objectContaining({ amount: -1000 }),
        ]),
      });
      await f.req
        .post(settlePath)
        .set(headers)
        .send({
          ...inspection,
          paymentAmount: 250,
          paymentMethod: 'CASH',
          expectedNetAmount: 251,
        })
        .expect(400);
      expect(await db.getRepository(Checkout).countBy({ leaseId: f.id })).toBe(
        0,
      );
      expect(
        await db
          .getRepository(Bill)
          .countBy({ leaseId: f.id, source: BillSource.SETTLEMENT }),
      ).toBe(0);
      const settle = (paymentAmount: number) =>
        f.req
          .post(settlePath)
          .set(headers)
          .send({
            ...inspection,
            expectedNetAmount: 250,
            paymentMethod: 'CASH',
            paymentAmount,
          });
      await settle(249.99).expect(400);
      const deposits = db.getRepository(Deposit);
      expect(await deposits.findOneByOrFail({ leaseId: f.id })).toMatchObject({
        paidAmount: 1000,
        refundedAmount: 0,
        deductedAmount: 0,
      });
      const result = await settle(actualAmount).expect(201);
      expect(result.body.data).toMatchObject({
        settlementNetAmount: 250,
        depositReturnedAmount: 1000,
      });
      const fees = await db
        .getRepository(Bill)
        .findBy({ leaseId: f.id, source: BillSource.SETTLEMENT });
      expect(fees.filter((bill) => bill.totalAmount !== 0)).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            totalAmount: -1000,
            settlementOffsetAmount: -1000,
            status: BillStatus.PAID,
          }),
          expect.objectContaining({
            totalAmount: 1250,
            settlementOffsetAmount: 1000,
            status: BillStatus.PAID,
          }),
        ]),
      );
      const payments = await db
        .getRepository(Payment)
        .findBy({ billId: In(fees.map((bill) => bill.id)) });
      expect(payments).toEqual([
        expect.objectContaining({
          amount: actualAmount,
          method: 'CASH',
          unallocatedAmount: actualAmount - 250,
        }),
      ]);
    },
  );

  it('净退付缺方式时撤销整笔结算，补齐后释放房间，重复提交不再支付', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const lease = await db.getRepository(Lease).findOneByOrFail({ id: f.id });
    const cash = db.getRepository(Payment);
    const bills = db.getRepository(Bill);
    const initialCash = await cash.countBy({ leaseId: f.id });
    const settlePath = await startCheckout(f);
    const settle = (options: { refundMethod?: string }) =>
      f.req
        .post(settlePath)
        .set(headers)
        .send({
          finalWaterReading: 0,
          finalPowerReading: 0,
          ...options,
        });
    const rejected = await settle({}).expect(400);
    expect(rejected.body.message).toContain('退付方式');
    expect(await db.getRepository(Checkout).countBy({ leaseId: f.id })).toBe(0);
    expect(
      await bills.countBy({ leaseId: f.id, source: BillSource.SETTLEMENT }),
    ).toBe(0);
    expect(await cash.countBy({ leaseId: f.id })).toBe(initialCash);
    expect(
      await db.getRepository(Room).findOneByOrFail({ id: lease.roomId }),
    ).toMatchObject({ status: 'PENDING_MOVE_OUT' });
    expect(
      await db.getRepository(Lease).findOneByOrFail({ id: f.id }),
    ).toMatchObject({
      status: 'ACTIVE',
      checkoutPlan: { terminateDate: date },
    });
    await settle({ refundMethod: 'CASH' }).expect(201);
    await settle({ refundMethod: 'CASH' }).expect(400);
    expect(await db.getRepository(Checkout).countBy({ leaseId: f.id })).toBe(1);
    expect(
      await db.getRepository(Room).findOneByOrFail({ id: lease.roomId }),
    ).toMatchObject({ status: 'VACANT' });
    expect(
      await db.getRepository(Lease).findOneByOrFail({ id: f.id }),
    ).toMatchObject({ status: 'TERMINATED' });
    const refunds = (await cash.findBy({ leaseId: f.id })).filter(
      (payment) => payment.amount < 0,
    );
    expect(refunds.map((payment) => payment.amount)).toEqual([-1000]);
  });

  it('卫生费逐项参与退租轧差，遗失钥匙押金不退，已部分退还的押金不重复退', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    await f.req
      .post(`${f.path}/keys`)
      .set(headers)
      .send({
        quantity: 3,
        amount: 150,
        method: 'CASH',
        requestId: randomUUID(),
      })
      .expect(201);
    await f.req
      .post(`${f.path}/keys/return`)
      .set(headers)
      .send({
        quantity: 1,
        amount: 50,
        method: 'CASH',
        requestId: randomUUID(),
      })
      .expect(201);
    const checkoutPlan = `/api/v1/staff/leases/${f.id}/checkout-plan`;
    await f.req
      .post(checkoutPlan)
      .set(headers)
      .send({ terminateDate: date, terminationReason: 'MUTUAL' })
      .expect(201);
    const terminated = await f.req
      .post(`${checkoutPlan}/settle`)
      .set(headers)
      .send({
        finalWaterReading: 0,
        finalPowerReading: 0,
        returnedKeyCount: 1,
        keyRefundAmount: 50,
        extraFees: [{ name: '卫生费', amount: 100, note: '退租清洁' }],
        refundMethod: 'CASH',
      })
      .expect(201);
    const settlements = await db
      .getRepository(Bill)
      .findBy({ leaseId: f.id, source: BillSource.SETTLEMENT });
    expect(
      settlements.reduce((sum, bill) => sum + requireBillAmount(bill), 0),
    ).toBe(-950);
    expect(settlements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: '卫生费',
          totalAmount: 100,
          note: '退租清洁',
        }),
      ]),
    );
    expect(terminated.body.data.settlementBillIds).toHaveLength(
      settlements.length,
    );
    const deposit = await db
      .getRepository(Deposit)
      .findOneByOrFail({ leaseId: f.id, type: 'KEY' as never });
    expect(deposit).toMatchObject({ refundedAmount: 100, deductedAmount: 50 });
  });

  it('工作台按房间选择临时收费租约，仅返回已生效的合同', async () => {
    enterFixture(app, headers);
    const f = await fixture(date);
    const rent = await db.getRepository(Lease).findOneByOrFail({ id: f.id });
    const select = () =>
      f.req
        .get('/api/v1/staff/leases')
        .query({
          activity: 'EFFECTIVE',
          roomId: rent.roomId,
          keyword: rent.ref,
        })
        .set(headers)
        .expect(200);
    expect((await select()).body.data.items).toMatchObject([{ id: f.id }]);
    await db
      .getRepository(Lease)
      .update(f.id, { legacyStage: LegacyLeaseStage.PENDING_PAYMENT });
    expect((await select()).body.data.items).toEqual([]);
  });

  it('临时收费一次收清，并发重试只登记一笔实收', async () => {
    enterFixture(app, headers);
    const f = await fixture(date, 600);
    const requestId = randomUUID();
    const input = {
      requestId,
      name: '上门服务费',
      amount: 35,
      date,
      note: '租客确认',
    };
    const submit = (data: object) =>
      f.req.post(`${f.path}/incidental`).set(headers).send(data);
    await submit(input).expect(400);
    await submit({ ...input, method: 'WECHAT', name: ' ' }).expect(400);
    expect(await db.getRepository(Bill).existsBy({ id: requestId })).toBe(
      false,
    );
    const collect = () => submit({ ...input, method: 'WECHAT' }).expect(201);
    const responses = await Promise.all([collect(), collect()]);
    for (const response of responses)
      expect(response.body.data).toMatchObject({
        id: responses[0].body.data.id,
        source: 'EXTRA',
        totalAmount: 35,
        paidAmount: 35,
        status: 'PAID',
      });
    expect(
      await db
        .getRepository(Payment)
        .findBy({ billId: responses[0].body.data.id }),
    ).toMatchObject([{ method: 'WECHAT', amount: 35, unallocatedAmount: 0 }]);
  });
  it('周期末换房结算协商费用，沿用网费，分别办理新旧房钥匙', async () => {
    enterFixture(app, headers);
    // 交接日必须能在上月找到同一天，否则如 12 月 31 日回推会被截到 11 月 30 日，丢失周期末前提。
    const now = startOfDay(businessDateStart()).date(15);
    const date = now.format('YYYY-MM-DD');
    jest
      .spyOn(businessDates, 'businessDateStart')
      .mockReturnValue(now.toDate());
    jest.spyOn(businessDates, 'businessToday').mockReturnValue(date);
    const start = now.add(1, 'day').subtract(1, 'month').format('YYYY-MM-DD');
    const f = await fixture(start);
    await f.req
      .post(`${f.path}/recurring`)
      .set(headers)
      .send({ name: '网费', monthlyAmount: 30, startDate: date })
      .expect(201);
    const netBill = await db
      .getRepository(Bill)
      .findOneByOrFail({ leaseId: f.id, source: BillSource.EXTRA });
    expect(netBill).toMatchObject({
      totalAmount: 30,
      periodStart: now.add(1, 'day').format('YYYY-MM-DD'),
    });
    await f.req
      .post(`/api/v1/staff/leases/${f.id}/payments`)
      .set(headers)
      .send({
        requestId: randomUUID(),
        amount: netBill.totalAmount,
        statementIds: [netBill.statementId],
        method: 'CASH',
      })
      .expect(201);
    await f.req
      .post(`${f.path}/keys`)
      .set(headers)
      .send({
        quantity: 2,
        amount: 100,
        method: 'CASH',
        requestId: randomUUID(),
      })
      .expect(201);
    const old = await db
      .getRepository(Lease)
      .findOneOrFail({ where: { id: f.id }, relations: { room: true } });
    const room = await db
      .getRepository(Room)
      .findOneByOrFail({ apartmentId: old.room.apartmentId, roomNo: '102' });
    const transferPath = `/api/v1/staff/leases/${f.id}/transfer`;
    const handoverDate = now.add(1, 'day').format('YYYY-MM-DD');
    await f.req
      .post(transferPath + '-plan')
      .set(headers)
      .send({ handoverDate, targetRoomId: room.id })
      .expect(201);
    jest.spyOn(businessDates, 'businessToday').mockReturnValue(handoverDate);
    const transfer = {
      targetRoomId: room.id,
      handoverDate,
      newEndDate: now.add(1, 'year').format('YYYY-MM-DD'),
      returnedKeyCount: 2,
      keyRefundAmount: 100,
      finalWaterReading: 2.5,
      finalPowerReading: 10,
      initialWaterReading: 120.5,
      initialPowerReading: 240,
      refundMethod: 'CASH',
      rentCycle: 'MONTHLY',
      rentAmount: 1000,
      waterUnitPrice: 4,
      powerUnitPrice: 0.8,
    };
    const preview = await f.req
      .get(`${transferPath}/utility-context`)
      .query({ terminateDate: date })
      .set(headers)
      .expect(200);
    expect(preview.body.data).toMatchObject({
      water: { previousValue: 0, billingStartValue: 0, unitPrice: 4 },
      power: { previousValue: 0, billingStartValue: 0, unitPrice: 0.8 },
    });
    for (const readings of [
      { initialWaterReading: undefined },
      { initialPowerReading: undefined },
      { initialPowerReading: null },
      { finalWaterReading: undefined },
      { finalPowerReading: undefined },
      { finalWaterReading: null, finalPowerReading: null },
    ]) {
      await f.req
        .post(transferPath)
        .set(headers)
        .send({ ...transfer, ...readings })
        .expect(400);
    }
    await f.req
      .post(transferPath)
      .set(headers)
      .send({ ...transfer, transferFeeAmount: -1 })
      .expect(400);
    const result = await f.req
      .post(transferPath)
      .set(headers)
      .send({
        ...transfer,
        transferFeeAmount: 35.5,
        terminationReason: 'TENANT',
      })
      .expect(201);
    expect(result.body.data.checkout).toMatchObject({
      isEarly: true,
      tenantPenaltyAmount: 0,
      landlordCompensationAmount: 0,
      depositReturnedAmount: 100,
      utilityAmount: 18,
    });
    const { rentAdjustmentAmount, settlementNetAmount } = result.body.data
      .checkout as {
      rentAdjustmentAmount: number;
      settlementNetAmount: number;
    };
    expect(settlementNetAmount).toBe(rentAdjustmentAmount + 35.5 + 18 - 100);
    const history = await f.req
      .get('/api/v1/staff/checkouts')
      .query({ leaseId: f.id })
      .set(headers)
      .expect(200);
    expect(history.body.data.items).toContainEqual(
      expect.objectContaining({ leaseId: f.id, isTransferOut: true }),
    );
    expect(
      await db.getRepository(Bill).findOneByOrFail({
        leaseId: f.id,
        source: BillSource.SETTLEMENT,
        name: '换房费',
      }),
    ).toMatchObject({ totalAmount: 35.5, status: BillStatus.PAID });
    const newId = result.body.data.renewal.leaseId as string;
    const chargeSummary = await f.req
      .get(`/api/v1/staff/leases/${newId}/charges`)
      .set(headers)
      .expect(200);
    expect(chargeSummary.body.data.charges).toEqual([
      expect.objectContaining({
        name: '网费',
        monthlyAmount: 30,
        startDate: date,
        prepaidThrough: netBill.periodEnd,
        nextMonth: 0,
      }),
    ]);
    expect(chargeSummary.body.data.keyRecords).toEqual([]);
    const key = await db
      .getRepository(Deposit)
      .findOneByOrFail({ leaseId: f.id, type: 'KEY' as never });
    expect(key.refundedAmount).toBe(100);
    const newLease = await db.getRepository(Lease).findOneOrFail({
      where: { id: newId },
      relations: { room: { apartment: true } },
    });
    const newFees = { leaseId: newId, name: '网费' };
    expect(await db.getRepository(Bill).countBy(newFees)).toBe(0);
    await app.get(BillingEngineService).billUpTo(newId, {
      horizon: startOfDay(newLease.startDate).add(1, 'month').toDate(),
    });
    expect(await db.getRepository(Bill).findBy(newFees)).toMatchObject([
      {
        totalAmount: 30,
        periodStart: startOfDay(netBill.periodEnd)
          .add(1, 'day')
          .format('YYYY-MM-DD'),
      },
    ]);
    for (const [meterType, previousReading, currentReading, amount] of [
      [MeterType.WATER, 120.5, 123, 10],
      [MeterType.POWER, 240, 250, 8],
    ] as const) {
      const bill = await db.getRepository(Bill).findOneByOrFail({
        leaseId: newId,
        source: BillSource.PERIODIC,
        meterType,
      });
      const path = `/api/v1/staff/bills/${bill.id}/utility-reading`;
      const context = await f.req.get(path).set(headers).expect(200);
      expect(context.body.data.previousReading).toBe(previousReading);
      await f.req.post(path).set(headers).send({ currentReading }).expect(201);
      expect(
        await db.getRepository(Bill).findOneByOrFail({ id: bill.id }),
      ).toMatchObject({ totalAmount: amount });
    }
  });
  it('房租已部分收款时补开网费单，不重新分配已经收取的押金', async () => {
    enterFixture(app, headers);
    const f = await fixture(date, 1050);
    const before = await db
      .getRepository(Deposit)
      .findOneByOrFail({ leaseId: f.id, type: 'ROOM' as never });
    expect(before.paidAmount).toBe(50);
    await f.req
      .post(`${f.path}/recurring`)
      .set(headers)
      .send({ name: '网费', monthlyAmount: 30, startDate: date })
      .expect(201);
    const after = await db
      .getRepository(Deposit)
      .findOneByOrFail({ id: before.id });
    expect(after.paidAmount).toBe(50);
    expect(
      await db
        .getRepository(Bill)
        .countBy({ leaseId: f.id, source: BillSource.EXTRA }),
    ).toBe(1);
  });
  it('按约定日期完成结算后可作废无净现金结算并恢复钥匙', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    await f.req
      .post(`${f.path}/keys`)
      .set(headers)
      .send({
        requestId: randomUUID(),
        quantity: 1,
        amount: 50,
        method: 'CASH',
      })
      .expect(201);
    const path = `/api/v1/staff/leases/${f.id}/checkout-plan`;
    await f.req
      .post(path)
      .set(headers)
      .send({ terminateDate: date, terminationReason: 'MUTUAL' })
      .expect(201);
    const reminders = await f.req
      .get('/api/v1/staff/reminders')
      .set(headers)
      .expect(200);
    expect(reminders.body.data).toContainEqual(
      expect.objectContaining({
        type: 'CHECKOUT_PENDING',
        metadata: expect.objectContaining({ leaseId: f.id }),
      }),
    );
    const result = await f.req
      .post(`${path}/settle`)
      .set(headers)
      .send({
        returnedKeyCount: 1,
        keyRefundAmount: 50,
        finalWaterReading: 0,
        finalPowerReading: 0,
        extraFees: [{ name: '清理费用', amount: 1050 }],
      })
      .expect(201);
    expect(result.body.data.settlementNetAmount).toBe(0);
    const cleared = await f.req
      .get('/api/v1/staff/reminders')
      .set(headers)
      .expect(200);
    expect(cleared.body.data).not.toContainEqual(
      expect.objectContaining({
        type: 'CHECKOUT_PENDING',
        metadata: expect.objectContaining({ leaseId: f.id }),
      }),
    );
    await f.req.delete(path).set(headers).expect(400);
    await f.req
      .post(`/api/v1/staff/checkouts/${result.body.data.checkoutId}/void`)
      .set(headers)
      .send({ reason: '重新核对' })
      .expect(201);
    const chargeSummary = await f.req.get(f.path).set(headers).expect(200);
    expect(chargeSummary.body.data).toMatchObject({
      keyHolding: 1,
      keyDepositBalance: 50,
      keyRecords: expect.arrayContaining([
        expect.objectContaining({ action: 'RETURN', reversed: true }),
      ]),
    });
  });

  it('未收的下期房租和固定费不阻止退租，报价不动账，撤销后原单恢复', async () => {
    enterFixture(app, headers);
    const f = await fixture(date, 1050, [{ name: '管理费', amount: 50 }]);
    await app
      .get(BillingEngineService)
      .billUpTo(f.id, { horizon: now.add(1, 'month').toDate() });
    const bills = db.getRepository(Bill);
    const advance = await bills.findBy({
      leaseId: f.id,
      source: BillSource.PERIODIC,
      status: BillStatus.UNPAID,
    });
    expect(
      advance.map((b) => b.totalAmount).sort((a, b) => Number(a) - Number(b)),
    ).toEqual([50, 1000]);
    const ids = advance.map((b) => b.id);
    const path = await startCheckout(f);
    const quote = await f.req
      .post(path.replace('/settle', '/payment-quote'))
      .set(headers)
      .send({})
      .expect(201);
    expect(quote.body.data.netAmount).toBe(0);
    expect(
      await bills.countBy({ id: In(ids), status: BillStatus.UNPAID }),
    ).toBe(2);
    const settled = await f.req.post(path).set(headers).send({}).expect(201);
    const checkoutId = settled.body.data.checkoutId as string;
    expect(
      await bills.countBy({
        id: In(ids),
        status: BillStatus.VOID,
        adjustmentCheckoutId: checkoutId,
      }),
    ).toBe(2);
    await f.req
      .post('/api/v1/staff/checkouts/' + checkoutId + '/void')
      .set(headers)
      .send({ reason: '继续履约' })
      .expect(201);
    const audits = await db
      .getRepository(BillAudit)
      .findBy({ billId: In(ids) });
    expect(audits.map((entry) => entry.action).sort()).toEqual([
      'RESTORE',
      'RESTORE',
      'VOID',
      'VOID',
    ]);
    for (const original of advance)
      expect(await bills.findOneByOrFail({ id: original.id })).toMatchObject({
        status: BillStatus.UNPAID,
        totalAmount: original.totalAmount,
        paidAmount: 0,
        adjustmentCheckoutId: null,
      });
  });

  it.each([0, 1])(
    '作废退租仅撤回本次新增的终读，保留原有读数（%i 个月前起租）',
    async (months) => {
      enterFixture(app, headers);
      const f = await createPaidLease(app, headers, {
        startDate: now.subtract(months, 'month').format('YYYY-MM-DD'),
        roomDepositAmount: 0,
        billingHorizon: now.toDate(),
        initialWaterReading: 100,
        initialPowerReading: 50,
      });
      const readings = db.getRepository(MeterReading);
      const ids = async () =>
        (await readings.findBy({ leaseId: f.id })).map((r) => r.id).sort();
      const before = await ids();
      expect(before).toHaveLength(2);
      const path = await startCheckout(f);
      const result = await f.req
        .post(path)
        .set(headers)
        .send({ finalWaterReading: 100, finalPowerReading: 50 })
        .expect(201);
      expect(await ids()).toHaveLength(months ? 4 : 2);
      await f.req
        .post(`/api/v1/staff/checkouts/${result.body.data.checkoutId}/void`)
        .set(headers)
        .send({ reason: '继续履约' })
        .expect(201);
      expect(await ids()).toEqual(before);
    },
  );

  it.each([0, 50])('作废退租恢复原押金应收（实收 %i 元）', async (paid) => {
    enterFixture(app, headers);
    const f = await fixture(date, 1000 + paid);
    const deposits = db.getRepository(Deposit);
    const bills = db.getRepository(Bill);
    const deposit = await deposits.findOneByOrFail({ leaseId: f.id });
    const bill = await bills.findOneByOrFail({ id: deposit.billId! });
    expect(bill.paidAmount).toBe(paid);
    const path = await startCheckout(f);
    const result = await f.req
      .post(path)
      .set(headers)
      .send({
        extraFees: paid ? [{ name: '清洁', amount: paid }] : [],
      })
      .expect(201);
    expect((await bills.findOneByOrFail({ id: bill.id })).totalAmount).toBe(
      paid,
    );
    await f.req
      .post(`/api/v1/staff/checkouts/${result.body.data.checkoutId}/void`)
      .set(headers)
      .send({ reason: '重新核对' })
      .expect(201);
    expect(await bills.findOneByOrFail({ id: bill.id })).toMatchObject({
      totalAmount: bill.totalAmount,
      paidAmount: paid,
      status: bill.status,
      amountLockedAt: bill.amountLockedAt,
    });
    expect(await deposits.findOneByOrFail({ id: deposit.id })).toMatchObject({
      billId: bill.id,
      status: deposit.status,
      paidAmount: paid,
      refundedAmount: 0,
    });
  });

  it('现场退租补出遗漏的服务费，结清后重试不重复出账', async () => {
    enterFixture(app, headers);
    const start = now.subtract(1, 'month').format('YYYY-MM-DD');
    const f = await fixture(start);
    await db.getRepository(LeaseCharge).save({
      leaseId: f.id,
      name: '周期网费',
      startDate: start,
      monthlyAmount: 30,
      nextMonth: 1,
    });
    const path = await startCheckout(f);
    const settle = () =>
      f.req.post(path).set(headers).send({ refundMethod: 'CASH' });
    await settle().expect(400);
    const bill = await db.getRepository(Bill).findOneByOrFail({
      leaseId: f.id,
      name: '周期网费',
    });
    expect(bill.totalAmount).toBe(30);
    expect(await db.getRepository(Checkout).countBy({ leaseId: f.id })).toBe(0);
    await settle().expect(400);
    await f.req
      .post(`/api/v1/staff/leases/${f.id}/payments`)
      .set(headers)
      .send({
        requestId: randomUUID(),
        statementIds: [bill.statementId],
        amount: 30,
        method: 'CASH',
      })
      .expect(201);
    await settle().expect(201);
    expect(
      await db.getRepository(Bill).countBy({
        leaseId: f.id,
        name: '周期网费',
      }),
    ).toBe(1);
  });

  it('退出直接解约并保留原账单，禁止从经营接口删除公寓', async () => {
    enterFixture(app, headers);
    const f = await fixture(date, 1050);
    const lease = await db.getRepository(Lease).findOneByOrFail({ id: f.id });
    const room = await db
      .getRepository(Room)
      .findOneByOrFail({ id: lease.roomId });
    const bills = db.getRepository(Bill);
    const previous = (
      await f.req
        .get(
          '/api/v1/staff/master-leases/' +
            lease.masterLeaseId +
            '/exit/preview',
        )
        .set(headers)
        .expect(200)
    ).body.data;
    await createUnpaidFee(app, f.id, '新增未收费用', 80);
    const count = await bills.countBy({ leaseId: f.id });
    expect(count).toBeGreaterThan(0);
    const url = `/api/v1/staff/master-leases/${lease.masterLeaseId}/exit`;
    const periodLedger = () =>
      f.req
        .get('/api/v1/staff/ledger/apartments/' + room.apartmentId)
        .query({ period: date.slice(0, 7) })
        .set(headers)
        .expect(200);
    const preview = (
      await f.req
        .get(url + '/preview')
        .set(headers)
        .expect(200)
    ).body.data;
    expect(preview.leases).toContainEqual(
      expect.objectContaining({ id: f.id }),
    );
    const before = (await periodLedger()).body.data;
    const input = {
      exitedAt: new Date().toISOString(),
      previewToken: preview.token,
      income: 250,
      expense: 80,
    };
    await f.req
      .post(url)
      .set(headers)
      .send({ ...input, previewToken: previous.token })
      .expect(409);
    await f.req.post(url).set(headers).send(input).expect(204);
    await f.req.post(url).set(headers).send(input).expect(204);
    expect(
      await db.getRepository(Lease).findOneByOrFail({ id: f.id }),
    ).toMatchObject({ status: 'TERMINATED', occupiesRoom: false });
    expect((await periodLedger()).body.data).toMatchObject({
      received: before.received + 250,
      paid: before.paid + 80,
    });
    expect(await bills.countBy({ leaseId: f.id })).toBe(count);
    await f.req
      .delete('/api/v1/staff/apartments/' + room.apartmentId)
      .set(headers)
      .expect(404);
    expect(await bills.countBy({ leaseId: f.id })).toBe(count);
  });

  it('分表换表及回零权限、跨段用量与重复出账', async () => {
    enterFixture(app, headers);
    const f = await createPaidLease(app, headers, {
      startDate: date,
      waterUnitPrice: 2.5,
      initialWaterReading: 100,
      initialPowerReading: 90,
    });
    const engine = app.get(BillingEngineService);
    const horizon = now.add(1, 'month');
    const run = () => engine.billUpTo(f.id, { horizon: horizon.toDate() });
    await run();
    const { roomId } = await db
      .getRepository(Lease)
      .findOneByOrFail({ id: f.id });
    const recorder = await createMember(app, headers, ['meter:record']);
    const input = {
      roomId,
      leaseId: f.id,
      month: horizon.format('YYYY-MM'),
      waterValue: 120,
      powerValue: 15,
      powerTransition: {
        kind: 'REPLACEMENT',
        oldFinalValue: 100,
        newInitialValue: 0,
        reason: '更换电表',
      },
    };
    const record = (actor: Record<string, string>, kind: string) =>
      f.req
        .post('/api/v1/staff/meter-readings')
        .set(actor)
        .send({
          ...input,
          powerTransition: { ...input.powerTransition, kind },
        });
    const readings = () =>
      db
        .getRepository(MeterReading)
        .find({ where: { leaseId: f.id }, order: { id: 'ASC' } });
    const bills = () =>
      db.getRepository(Bill).find({
        where: { leaseId: f.id, category: BillCategory.UTILITY },
        order: { id: 'ASC' },
      });
    const initial = await readings(),
      pending = await bills();
    expect(pending).toHaveLength(2);
    for (const kind of ['RESET', 'REPLACEMENT']) {
      const denied = await record(recorder.headers, kind).expect(400);
      expect(denied.body.message).toContain('管理员确认');
      expect(await readings()).toEqual(initial);
      expect(await bills()).toEqual(pending);
    }
    await record(headers, 'REPLACEMENT').expect(201);
    const issued = await bills();
    expect(issued).toHaveLength(2);
    expect(issued).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          meterType: 'WATER',
          totalAmount: 50,
          status: 'UNPAID',
        }),
        expect.objectContaining({
          meterType: 'POWER',
          totalAmount: 20,
          status: 'UNPAID',
        }),
      ]),
    );
    const saved = await readings();
    expect(saved).toHaveLength(initial.length + 2);
    expect(saved).toContainEqual(
      expect.objectContaining({
        value: 15,
        usageOffset: 100,
        transition: expect.objectContaining(input.powerTransition),
      }),
    );
    await run();
    expect(await bills()).toEqual(issued);
    expect(await readings()).toEqual(saved);
  });

  it('单间先抄水再抄电，留空不写零，补录不重复收水费', async () => {
    enterFixture(app, headers);
    const f = await createPaidLease(app, headers, {
      startDate: now.subtract(1, 'month').startOf('month').format('YYYY-MM-DD'),
      billingHorizon: now.toDate(),
      initialWaterReading: 100,
      initialPowerReading: 50,
      waterUnitPrice: 2.5,
    });
    const { roomId } = await db
      .getRepository(Lease)
      .findOneByOrFail({ id: f.id });
    const month = now.format('YYYY-MM');
    const path = '/api/v1/staff/meter-readings';
    const record = (dto: object) =>
      f.req
        .post(path)
        .set(headers)
        .send({ roomId, leaseId: f.id, month, ...dto });
    await record({}).expect(400);
    const first = await record({ waterValue: 120 }).expect(201);
    expect(first.body.data).not.toHaveProperty('powerReading');
    const tasks = await f.req
      .get(path + '/tasks')
      .set(headers)
      .query({ leaseId: f.id })
      .expect(200);
    expect(tasks.body.data.items).toContainEqual(
      expect.objectContaining({
        month,
        currentWaterValue: 120,
        currentPowerValue: null,
      }),
    );
    const second = await record({ powerValue: 50 }).expect(201);
    expect(second.body.data).not.toHaveProperty('waterReading');
    const bills = await db.getRepository(Bill).findBy({
      leaseId: f.id,
      category: BillCategory.UTILITY,
      source: BillSource.PERIODIC,
    });
    expect(bills.filter((b) => b.meterType === MeterType.WATER)).toMatchObject([
      { totalAmount: 50 },
    ]);
    expect(bills.filter((b) => b.meterType === MeterType.POWER)).toMatchObject([
      { totalAmount: 0 },
    ]);
  });

  it('批量抄表缺值整批校验，跨期倒退只拒绝异常房，修正后不重算成功项', async () => {
    enterFixture(app, headers);
    const startDate = now
      .subtract(1, 'month')
      .startOf('month')
      .format('YYYY-MM-DD');
    const prepare = async () => {
      const f = await createPaidLease(app, headers, {
        startDate,
        initialWaterReading: 20,
        initialPowerReading: 30,
        paymentAmount: 0,
      });
      const { roomId } = await db
        .getRepository(Lease)
        .findOneByOrFail({ id: f.id });
      return {
        leaseId: f.id,
        roomId,
        month: now.format('YYYY-MM'),
        waterValue: 25,
        powerValue: 35,
      };
    };
    const a = await prepare(),
      b = await prepare();
    const post = (readings: object[]) =>
      request(app.getHttpServer())
        .post('/api/v1/staff/meter-readings/batch')
        .set(headers)
        .send({ readings });
    const rows = (leaseId: string) =>
      db
        .getRepository(MeterReading)
        .find({ where: { leaseId }, order: { id: 'ASC' } });
    const beforeA = await rows(a.leaseId),
      beforeB = await rows(b.leaseId);
    await post([a, { ...b, waterValue: null }]).expect(400);
    expect(await rows(a.leaseId)).toEqual(beforeA);
    expect(await rows(b.leaseId)).toEqual(beforeB);
    const mixed = await post([a, { ...b, powerValue: 29 }]).expect(201);
    expect(mixed.body.data).toMatchObject([
      { roomId: a.roomId, success: true },
      {
        roomId: b.roomId,
        success: false,
        error: expect.stringContaining('30'),
      },
    ]);
    const successful = await rows(a.leaseId);
    expect(successful).toHaveLength(beforeA.length + 2);
    expect(await rows(b.leaseId)).toEqual(beforeB);
    const next = {
      ...a,
      month: now.add(1, 'month').format('YYYY-MM'),
      waterValue: 30,
      powerValue: 40,
    };
    const retry = await post([b, next]).expect(201);
    expect(retry.body.data).toMatchObject([
      { roomId: b.roomId, success: true },
      { roomId: a.roomId, success: true },
    ]);
    expect(await rows(b.leaseId)).toHaveLength(beforeB.length + 2);
    const all = await rows(a.leaseId);
    expect(all).toHaveLength(beforeA.length + 4);
    expect(all).toEqual(expect.arrayContaining(successful));
  });

  it.each(['新收款', '历史收款'])(
    '%s指定先收60后收100，多收20，原款退50先清预付再逆序退30',
    async (kind) => {
      enterFixture(app, headers);
      const f = await fixture();
      const a = await createUnpaidFee(app, f.id, '设备费', 100);
      const b = await createUnpaidFee(app, f.id, '维修费', 60);
      const result = await f.req
        .post('/api/v1/staff/leases/' + f.id + '/payments')
        .set(headers)
        .send({
          requestId: randomUUID(),
          amount: 180,
          method: 'CASH',
          statementIds: [b.statementId, a.statementId],
        })
        .expect(201);
      const id = result.body.data[0].id;
      // 强制同一时间写入，且 UUID 升序与实际核销顺序相反。
      const [low, high] = [randomUUID(), randomUUID()].sort();
      await db.query(
        `UPDATE payment_allocations SET "createdAt" = now(),
        id = CASE WHEN "billId" = $2 THEN $3::uuid ELSE $4::uuid END
        WHERE "paymentId" = $1`,
        [id, a.id, low, high],
      );
      const originals = () =>
        db.query(
          `SELECT * FROM payment_allocations WHERE "paymentId"=$1 AND amount>0 ORDER BY id`,
          [id],
        );
      expect(
        (await originals()).map(
          (row: { allocationOrder: string }) => row.allocationOrder,
        ),
      ).toEqual([expect.any(String), expect.any(String)]);
      if (kind === '历史收款')
        await db.query(
          'UPDATE payment_allocations SET "allocationOrder"=NULL WHERE "paymentId"=$1',
          [id],
        );
      const before = await originals();
      const payment = () => db.getRepository(Payment).findOneByOrFail({ id });
      const balances = () =>
        Promise.all(
          [a, b].map(
            async (bill) =>
              (await db.getRepository(Bill).findOneByOrFail({ id: bill.id }))
                .paidAmount,
          ),
        );
      expect(await payment()).toMatchObject({
        amount: 180,
        unallocatedAmount: 20,
      });
      expect(await balances()).toEqual([100, 60]);
      const input = { requestId: randomUUID(), amount: 50, method: 'CASH' };
      const refund = () =>
        f.req
          .post('/api/v1/staff/payments/' + id + '/refunds')
          .set(headers)
          .send(input)
          .expect(201);
      const first = await refund();
      expect((await refund()).body.data.id).toBe(first.body.data.id);
      expect(await payment()).toMatchObject({
        amount: 180,
        unallocatedAmount: 0,
      });
      expect(await balances()).toEqual([70, 60]);
      input.requestId = randomUUID();
      input.amount = 80;
      await refund();
      expect(await balances()).toEqual([0, 50]);
      expect(await originals()).toEqual(before);
    },
  );

  it('历史收款同刻三项按原勾选次序回退，首项之外也不按编号猜测', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const a = await createUnpaidFee(app, f.id, '设备费', 100);
    const b = await createUnpaidFee(app, f.id, '维修费', 60);
    const c = await createUnpaidFee(app, f.id, '清洁费', 40);
    const result = await f.req
      .post('/api/v1/staff/leases/' + f.id + '/payments')
      .set(headers)
      .send({
        requestId: randomUUID(),
        amount: 200,
        method: 'CASH',
        statementIds: [c.statementId, b.statementId, a.statementId],
      })
      .expect(201);
    const paymentId = result.body.data[0].id;
    const [low, high] = [randomUUID(), randomUUID()].sort();
    await db.query(
      `UPDATE payment_allocations SET "allocationOrder"=NULL, "createdAt"=now(),
      id=CASE "billId" WHEN $2 THEN $3::uuid WHEN $4 THEN $5::uuid ELSE id END
      WHERE "paymentId"=$1`,
      [paymentId, a.id, low, b.id, high],
    );
    await f.req
      .post('/api/v1/staff/payments/' + paymentId + '/refunds')
      .set(headers)
      .send({ requestId: randomUUID(), amount: 110, method: 'CASH' })
      .expect(201);
    const bills = db.getRepository(Bill);
    expect(await bills.findOneByOrFail({ id: a.id })).toMatchObject({
      paidAmount: 0,
    });
    expect(await bills.findOneByOrFail({ id: b.id })).toMatchObject({
      paidAmount: 50,
    });
    expect(await bills.findOneByOrFail({ id: c.id })).toMatchObject({
      paidAmount: 40,
    });
  });
});
