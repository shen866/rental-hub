import {
  createMember,
  createTestApp,
  createUser,
  enterFixture,
  nextPhone,
  switchToNewApartment,
} from './helpers';
import { OutboxEvent } from '../src/modules/events/outbox-event.entity';
import { DomainEventType } from '../src/modules/events/domain-event';
import * as businessDates from '../src/common/utils/date.util';
import { Checkout } from '../src/modules/inspections/entities/checkout.entity';
import { LandlordDepositTransaction } from '../src/modules/deposit-accounts/entities/landlord-deposit-transaction.entity';
import { LandlordDeposit } from '../src/modules/deposit-accounts/entities/landlord-deposit.entity';
import {
  ExpenseEngineService,
  masterPaymentSince,
} from '../src/modules/expenses';
import {
  Expense,
  ExpenseSource,
  ExpenseStatus,
} from '../src/modules/expenses/entities/expense.entity';
import { ApartmentManagementService } from '../src/modules/master-leases';
import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { ApartmentsService } from '../src/modules/apartments';
import {
  Apartment,
  ApartmentStatus,
} from '../src/modules/apartments/entities/apartment.entity';
import {
  Room,
  RoomStatus,
} from '../src/modules/apartments/entities/room.entity';
import { businessDateStart, startOfDay } from '../src/common/utils/date.util';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../src/modules/master-leases/entities/master-lease.entity';
import { ExpireMasterLeasesService } from '../src/modules/master-leases/services/expire-master-leases.service';

describe('拿房合同三状态与公寓使用权 (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let headers: Record<string, string>;
  const today = startOfDay(businessDateStart());

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    headers = (await createUser(app, 'owner')).headers;
  });

  afterAll(async () => {
    await app.close();
  });

  /** 建立未经营公寓，直接录入线下已签合同。 */
  async function recordContract(
    depositAmount = 0,
    confirmTakeover = true,
    rentStartDate = today.add(1, 'day').format('YYYY-MM-DD'),
    dates?: { startDate: string; paymentDay: number },
  ) {
    const req = request(app.getHttpServer());
    const apartmentId = await switchToNewApartment(app, headers);
    const landlord = await req
      .post('/api/v1/staff/landlords')
      .set(headers)
      .send({ name: '合同状态测试房东', phone: nextPhone() })
      .expect(201);
    await req
      .post(`/api/v1/staff/apartments/${apartmentId}/rooms/batch`)
      .set(headers)
      .send({ rooms: [{ roomNo: '101', bedroomCount: 1, livingRoomCount: 0 }] })
      .expect(201);
    const payload = {
      apartmentId,
      confirmTakeover,
      landlordId: landlord.body.data.id as string,
      startDate: today.format('YYYY-MM-DD'),
      endDate: today.add(1, 'year').format('YYYY-MM-DD'),
      rentStartDate,
      rentCycle: 'MONTHLY',
      rentAmount: 1000,
      depositAmount,
      ...dates,
    };
    const result = await req
      .post('/api/v1/staff/master-leases')
      .set(headers)
      .send(payload)
      .expect(201);
    return {
      apartmentId,
      id: result.body.data.id as string,
      payload,
      result: result.body.data as MasterLease,
    };
  }

  it('总表更正保留原单、双表快照，退出后拒绝写入', async () => {
    enterFixture(app, headers);
    const { id } = await recordContract();
    const api = request(app.getHttpServer());
    const path = '/api/v1/staff/utility-meters/' + id;
    const day = today.format('YYYY-MM-DD');
    const post = (data: object) =>
      api
        .post(path)
        .set(headers)
        .send({ day, ...data });
    await post({ water: { value: 10 }, power: { value: 50 } }).expect(201);
    const data = {
      water: { value: 12, price: 3 },
      power: { value: 60, price: 1 },
    };
    const viewer = await createMember(app, headers, ['expense:view']);
    await api.get(path).set(viewer.headers).expect(200);
    await api
      .post(path)
      .set(viewer.headers)
      .send({ day, ...data })
      .expect(403);
    await post({ ...data, power: { value: 4, price: 1 } }).expect(400);
    await post(data).expect(201);
    const read = async () =>
      (await api.get(path).set(headers).expect(200)).body.data;
    const row = (await read()).records[0];
    expect(row.estimate).toBe(16);
    const bill = () =>
      api
        .post(path + '/confirm')
        .set(headers)
        .send({ readingId: row.id, amount: 16 });
    const actual = await bill().expect(201);
    await api
      .post('/api/v1/staff/expenses/' + actual.body.data.id + '/pay')
      .set(headers)
      .send({ requestId: randomUUID(), amount: 16, method: 'CASH' })
      .expect(201);
    await bill().expect(400);
    await post({
      ...data,
      previousId: row.id,
      water: { value: 13, price: 3 },
      reason: '校正',
    }).expect(201);
    const history = await read();
    expect(history.contractExpenses).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ masterLeaseId: id, source: 'CONTRACT' }),
      ]),
    );
    expect(
      history.records.map((r: { estimate: number }) => r.estimate),
    ).toEqual([19, 16]);
    expect(history.expenses[0]).toMatchObject({
      totalAmount: 16,
      paidAmount: 16,
    });
    const reset = {
      day,
      previousId: history.records[0].id,
      reason: '回零核对',
      power: data.power,
      water: {
        value: 2,
        price: 3,
        transition: {
          kind: 'RESET',
          oldFinalValue: 20,
          newInitialValue: 0,
          reason: '回零',
        },
      },
    };
    const recorder = await createMember(app, headers, [
      'expense:view',
      'meter:record',
    ]);
    await api.post(path).set(recorder.headers).send(reset).expect(403);
    await post(reset).expect(201);
    const latest = await read();
    expect(latest.records[0].water.usage).toBe(12);
    expect(latest.expenses[0]).toMatchObject({
      totalAmount: 16,
      paidAmount: 16,
    });
    await api
      .post(path)
      .set(recorder.headers)
      .send({
        ...data,
        day,
        previousId: latest.records[0].id,
        reason: '取消回零',
      })
      .expect(403);
    await app
      .get(ApartmentManagementService)
      .exit(
        id,
        new Date(),
        0,
        0,
        (await app.get(ApartmentManagementService).previewExit(id)).token,
      );
    await post(data).expect(400);
  });
  it('纯押金更正沿用原归期，预览后支付租金仍可按一次押金计划确认', async () => {
    enterFixture(app, headers);
    const { id, payload } = await recordContract(100);
    const engine = app.get(ExpenseEngineService);
    await engine.billExpensesUpTo(id, {
      horizon: startOfDay(payload.rentStartDate).toDate(),
    });
    const req = request(app.getHttpServer());
    const path = '/api/v1/staff/master-leases/' + id;
    const contracts = dataSource.getRepository(MasterLease);
    const lease = await contracts.findOneByOrFail({ id });
    const input = {
      rentAmount: lease.rentAmount,
      paymentDay: lease.paymentDay,
      depositAmount: 150,
      revision: lease.updatedAt.toISOString(),
      reason: '核对押金',
    };
    const rent = await dataSource
      .getRepository(Expense)
      .findOneByOrFail({ masterLeaseId: id, source: ExpenseSource.CONTRACT });
    const rentPlan = jest.spyOn(engine, 'planRentReconciliation');
    const deposits = jest.spyOn(engine, 'planContractDeposit');
    try {
      const preview = await req
        .post(path + '/corrections/preview')
        .set(headers)
        .send(input)
        .expect(200);
      expect(preview.body.data).toMatchObject({
        periods: [],
        depositDifference: 50,
        nextBillingDate: lease.nextBillingDate,
      });
      await req
        .post('/api/v1/staff/expenses/' + rent.id + '/pay')
        .set(headers)
        .send({ amount: 1000, method: 'CASH', requestId: randomUUID() })
        .expect(201);
      await req
        .post(path + '/corrections')
        .set(headers)
        .send({ ...input, previewToken: preview.body.data.token })
        .expect(204);
      expect(deposits).toHaveBeenCalledTimes(2);
      expect(rentPlan).not.toHaveBeenCalled();
      const saved = await contracts.findOneByOrFail({ id });
      expect(saved.nextBillingDate).toEqual(lease.nextBillingDate);
      expect(saved.rentCorrections?.at(-1)).not.toHaveProperty('rentPeriods');
      expect(saved.depositAmount).toBe(150);
    } finally {
      deposits.mockRestore();
      rentPlan.mockRestore();
    }
  });

  it('提前按协商期限出账后，更正原到期日保留已按新期限出具的账单', async () => {
    enterFixture(app, headers);
    const date = (month: number) =>
      today.add(month, 'month').format('YYYY-MM-DD');
    const { id } = await recordContract();
    const req = request(app.getHttpServer());
    const path = '/api/v1/staff/master-leases/' + id;
    await req
      .post(path + '/amendments')
      .set(headers)
      .send({ effectiveDate: date(1), endDate: date(8), reason: '核定新期限' })
      .expect(204);
    await app
      .get(ExpenseEngineService)
      .billExpensesUpTo(id, { horizon: today.add(4, 'month').toDate() });
    const repo = dataSource.getRepository(MasterLease);
    const lease = await repo.findOneByOrFail({ id });
    const input = {
      rentAmount: lease.rentAmount,
      paymentDay: lease.paymentDay,
      endDate: date(2),
      reason: '核对原期限',
      revision: lease.updatedAt.toISOString(),
    };
    const bills = dataSource.getRepository(Expense);
    const where = { masterLeaseId: id };
    const rows = await bills.findBy(where);
    expect(rows.length).toBeGreaterThan(2);
    const preview = await req
      .post(path + '/corrections/preview')
      .set(headers)
      .send(input)
      .expect(200);
    expect(preview.body.data.periods).toEqual([]);
    await req
      .post(path + '/corrections')
      .set(headers)
      .send({ ...input, previewToken: preview.body.data.token })
      .expect(204);
    expect(await bills.countBy(where)).toBe(rows.length);
    expect(await repo.findOneByOrFail({ id })).toMatchObject({
      endDate: date(8),
      nextBillingDate: lease.nextBillingDate,
    });
  });

  it.each([-1, 0])(
    '协商延期生效日偏移 %i 天更正原到期日，最终期限仍为协商延期',
    async (offset) => {
      enterFixture(app, headers);
      const { id } = await recordContract();
      const req = request(app.getHttpServer());
      const path = '/api/v1/staff/master-leases/' + id;
      const contracts = dataSource.getRepository(MasterLease);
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
        const details = (await req.get(path).set(headers).expect(200)).body
          .data;
        const input = {
          rentAmount: details.rentAmount,
          paymentDay: details.paymentDay,
          revision: details.updatedAt,
          endDate: corrected,
          reason: '核对原合同到期日',
        };
        const preview = await req
          .post(path + '/corrections/preview')
          .set(headers)
          .send(input)
          .expect(200);
        await req
          .post(path + '/corrections')
          .set(headers)
          .send({ ...input, previewToken: preview.body.data.token })
          .expect(204);
        const saved = await contracts.findOneByOrFail({ id });
        expect(saved.endDate).toBe(extended);
        expect(saved.rentChanges).toMatchObject([
          { effectiveDate, previousEndDate: corrected, endDate: extended },
        ]);
      } finally {
        clock.mockRestore();
      }
    },
  );

  it('反序登记两次期限变更，原期限更正后依次撤销仍还原更正值', async () => {
    enterFixture(app, headers);
    const { id } = await recordContract();
    const req = request(app.getHttpServer());
    const path = '/api/v1/staff/master-leases/' + id;
    const repo = dataSource.getRepository(MasterLease);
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
    const input = {
      rentAmount: lease.rentAmount,
      paymentDay: lease.paymentDay,
      endDate: date(6),
      revision: lease.updatedAt.toISOString(),
      reason: '核对原期限',
    };
    const preview = await req
      .post(path + '/corrections/preview')
      .set(headers)
      .send(input)
      .expect(200);
    await req
      .post(path + '/corrections')
      .set(headers)
      .send({ ...input, previewToken: preview.body.data.token })
      .expect(204);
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

  it('签约后接管，提前七天出首期应付且免租期不计费，重复补跑不重复出账', async () => {
    enterFixture(app, headers);
    const start = today.add(2, 'month').startOf('month').add(4, 'day');
    const { id, payload } = await recordContract(
      0,
      false,
      start.format('YYYY-MM-DD'),
      {
        startDate: today.subtract(3, 'day').format('YYYY-MM-DD'),
        paymentDay: 9,
      },
    );
    await request(app.getHttpServer())
      .post('/api/v1/staff/master-leases/' + id + '/takeover')
      .set(headers)
      .expect(204);
    const engine = app.get(ExpenseEngineService);
    const rents = () =>
      dataSource.manager.findBy(Expense, {
        masterLeaseId: id,
        source: ExpenseSource.CONTRACT,
      });
    await engine.billExpensesUpTo(id, {
      horizon: start.subtract(8, 'day').toDate(),
    });
    expect(await rents()).toEqual([]);
    for (let i = 0; i < 2; i++)
      await engine.billExpensesUpTo(id, {
        horizon: start.subtract(7, 'day').toDate(),
      });
    expect(await rents()).toMatchObject([
      {
        periodStart: payload.rentStartDate,
        dueDate: start.date(9).format('YYYY-MM-DD'),
        totalAmount: 1000,
      },
    ]);
  });

  /** 通过付款和合同更正入口构造多付，不直接改写账单。 */
  async function correctPaidRent(...amounts: number[]) {
    const { id, payload } = await recordContract();
    const repo = dataSource.getRepository(Expense);
    const req = request(app.getHttpServer());
    const path = '/api/v1/staff/master-leases/' + id;
    await app.get(ExpenseEngineService).billExpensesUpTo(id, {
      horizon: startOfDay(payload.rentStartDate).toDate(),
    });
    const original = await repo.findOneByOrFail({ masterLeaseId: id });
    await req
      .post('/api/v1/staff/expenses/' + original.id + '/pay')
      .set(headers)
      .send({ amount: 1000, method: 'CASH', requestId: randomUUID() })
      .expect(201);
    for (const rentAmount of amounts) {
      const lease = (await req.get(path).set(headers).expect(200)).body.data;
      const input = {
        rentAmount,
        paymentDay: lease.paymentDay,
        revision: lease.updatedAt,
        reason: '核对租金',
      };
      const preview = (
        await req
          .post(path + '/corrections/preview')
          .set(headers)
          .send(input)
          .expect(200)
      ).body.data;
      await req
        .post(path + '/corrections')
        .set(headers)
        .send({ ...input, previewToken: preview.token })
        .expect(204);
    }
    return { id, repo, req };
  }

  it('已付房租调减后实际追回一次，超额拒绝且重放不重复写负流水', async () => {
    enterFixture(app, headers);
    const { id, repo, req } = await correctPaidRent(800);
    const credit = await repo.findOneByOrFail({
      masterLeaseId: id,
      status: ExpenseStatus.REFUND_PENDING,
    });
    const recover = (amount: number, requestId = randomUUID()) =>
      req
        .post('/api/v1/staff/expenses/' + credit.id + '/recover')
        .set(headers)
        .send({ amount, requestId, method: 'CASH' });
    await recover(201).expect(400);
    const key = randomUUID();
    const first = await recover(200, key).expect(201);
    expect(first.body.data.amount).toBe(-200);
    expect((await recover(200, key).expect(201)).body.data.id).toBe(
      first.body.data.id,
    );
    const rows = await repo.find({
      where: { masterLeaseId: id },
      relations: { disbursements: true },
    });
    expect(
      rows
        .flatMap((row) => row.disbursements.map((d) => d.amount))
        .sort((a, b) => a - b),
    ).toEqual([-200, 1000]);
    expect(rows.every((row) => row.status === ExpenseStatus.PAID)).toBe(true);
  });

  it('已付清租金调减再恢复且未办理追回时，无待付待追回余额', async () => {
    enterFixture(app, headers);
    const { id, repo } = await correctPaidRent(800, 1000);
    const rows = await repo.find({
      where: { masterLeaseId: id },
      relations: { disbursements: true },
    });
    expect(rows.reduce((sum, row) => sum + row.totalAmount, 0)).toBe(1000);
    expect(
      rows.flatMap((row) => row.disbursements).map((payment) => payment.amount),
    ).toEqual([1000]);
    expect(rows.filter((row) => row.status !== ExpenseStatus.PAID)).toEqual([]);
  });

  it('月末账期并发登记协商价后更正原租金，只调整旧账期并保留新价', async () => {
    enterFixture(app, headers);
    let origin = today.add(1, 'month').endOf('month').startOf('day');
    while (origin.date() !== 31 || origin.add(1, 'month').date() === 31)
      origin = origin.add(1, 'month').endOf('month').startOf('day');
    const { id } = await recordContract(0, true, origin.format('YYYY-MM-DD'));
    const req = request(app.getHttpServer());
    const path = '/api/v1/staff/master-leases/' + id;
    const generate = (date: Date) =>
      app.get(ExpenseEngineService).billExpensesUpTo(id, { horizon: date });
    await generate(origin.toDate());
    const repo = dataSource.getRepository(Expense);
    const original = await repo.findOneByOrFail({ masterLeaseId: id });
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
    const lease = (await req.get(path).set(headers).expect(200)).body.data;
    const correction = {
      rentAmount: 900,
      paymentDay: lease.paymentDay,
      revision: lease.updatedAt,
      reason: '更正签约租金',
    };
    const preview = (
      await req
        .post(path + '/corrections/preview')
        .set(headers)
        .send(correction)
        .expect(200)
    ).body.data;
    expect(preview.periods).toMatchObject([
      { expenseId: original.id, difference: -100 },
    ]);
    const payload = { ...correction, previewToken: preview.token };
    const submits = await Promise.all(
      [1, 2].map(() =>
        req
          .post(path + '/corrections')
          .set(headers)
          .send(payload),
      ),
    );
    expect(submits.map((result) => result.status).sort()).toEqual([204, 409]);
    await generate(origin.add(2, 'month').toDate());
    await generate(origin.add(2, 'month').toDate());
    const bills = await repo.find({
      where: { masterLeaseId: id },
      order: { periodStart: 'ASC' },
    });
    const contract = await dataSource
      .getRepository(MasterLease)
      .findOneByOrFail({ id });
    expect(contract.rentChanges).toHaveLength(1);
    expect(contract.nextBillingDate).toBe(
      origin.add(3, 'month').format('YYYY-MM-DD'),
    );
    expect(
      bills
        .filter((row) => !row.adjustsExpenseId)
        .map((row) => [row.periodStart, row.totalAmount]),
    ).toEqual([
      [origin.format('YYYY-MM-DD'), 1000],
      [effectiveDate, agreed],
      [origin.add(2, 'month').format('YYYY-MM-DD'), agreed],
    ]);
    expect(bills.filter((row) => row.adjustsExpenseId)).toMatchObject([
      { adjustsExpenseId: original.id, totalAmount: -100 },
    ]);
  });

  it.each([-1, 4])(
    '作废首期后移动起收租日 %i 天再还原，仅重出作废期',
    async (offset) => {
      enterFixture(app, headers);
      const { id, payload } = await recordContract();
      const req = request(app.getHttpServer()),
        path = '/api/v1/staff/master-leases/' + id;
      const repo = dataSource.getRepository(Expense),
        contracts = dataSource.getRepository(MasterLease);
      const origin = startOfDay(payload.rentStartDate);
      await app
        .get(ExpenseEngineService)
        .billExpensesUpTo(id, { horizon: origin.add(1, 'month').toDate() });
      const rows = await repo.find({
        where: { masterLeaseId: id },
        order: { periodStart: 'ASC' },
      });
      expect(rows).toHaveLength(2);
      await req
        .post('/api/v1/staff/expenses/' + rows[0].id + '/void')
        .set(headers)
        .expect(201);
      const initial = (await contracts.findOneByOrFail({ id })).nextBillingDate;
      for (const date of [origin.add(offset, 'day'), origin]) {
        const current = (await req.get(path).set(headers)).body.data;
        const input = {
          rentStartDate: date.format('YYYY-MM-DD'),
          paymentDay: current.paymentDay,
          rentAmount: 1000,
          revision: current.updatedAt,
          reason: '核对',
        };
        const preview = (
          await req
            .post(path + '/corrections/preview')
            .set(headers)
            .send(input)
            .expect(200)
        ).body.data;
        await req
          .post(path + '/corrections')
          .set(headers)
          .send({ ...input, previewToken: preview.token })
          .expect(204);
      }
      expect((await contracts.findOneByOrFail({ id })).nextBillingDate).toEqual(
        initial,
      );
      for (let i = 0; i < 2; i++)
        await app
          .get(ExpenseEngineService)
          .billExpensesUpTo(id, { horizon: origin.add(1, 'month').toDate() });
      const active = (
        await repo.find({
          where: { masterLeaseId: id },
          order: { periodStart: 'ASC' },
        })
      ).filter((row) => row.status !== ExpenseStatus.VOID);
      expect(active.map((row) => [row.periodStart, row.totalAmount])).toEqual([
        [origin.format('YYYY-MM-DD'), 1000],
        [origin.add(1, 'month').format('YYYY-MM-DD'), 1000],
      ]);
      expect(active[1].id).toBe(rows[1].id);
      expect((await contracts.findOneByOrFail({ id })).nextBillingDate).toBe(
        origin.add(2, 'month').format('YYYY-MM-DD'),
      );
    },
  );
  it('预览协商变更后发生出账，须重新确认实际生效账期', async () => {
    enterFixture(app, headers);
    const { id } = await recordContract();
    const req = request(app.getHttpServer());
    const path = '/api/v1/staff/master-leases/' + id + '/amendments';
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
      (await dataSource.getRepository(MasterLease).findOneByOrFail({ id }))
        .rentChanges ?? [],
    ).toHaveLength(0);
    await app
      .get(ExpenseEngineService)
      .billExpensesUpTo(id, { horizon: startOfDay(effectiveDate).toDate() });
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
      (await dataSource.getRepository(MasterLease).findOneByOrFail({ id }))
        .rentChanges,
    ).toHaveLength(1);
  });

  it('已结清拿房账单的录入差额另开冲减单，协商价按日期适用', async () => {
    enterFixture(app, headers);
    const { id } = await recordContract();
    await app
      .get(ExpenseEngineService)
      .billExpensesUpTo(id, { horizon: today.add(1, 'day').toDate() });
    const expenses = dataSource.getRepository(Expense);
    const original = await expenses.findOneByOrFail({ masterLeaseId: id });
    const req = request(app.getHttpServer());
    await req
      .post(`/api/v1/staff/expenses/${original.id}/pay`)
      .set(headers)
      .send({
        amount: 1000,
        method: 'CASH',
        requestId: randomUUID(),
      })
      .expect(201);
    const url = '/api/v1/staff/master-leases/' + id;
    const contract = await req.get(url).set(headers).expect(200);
    await req
      .post(url + '/corrections')
      .set(headers)
      .send({
        rentAmount: 800,
        paymentDay: 9,
        reason: '核对原合同',
        revision: contract.body.data.updatedAt,
      })
      .expect(204);
    expect(await expenses.findOneByOrFail({ id: original.id })).toMatchObject({
      totalAmount: 1000,
      paidAmount: 1000,
      status: 'PAID',
    });
    expect(
      await expenses.findOneByOrFail({ adjustsExpenseId: original.id }),
    ).toMatchObject({
      totalAmount: -200,
      paidAmount: 0,
      status: 'REFUND_PENDING',
    });
    const start = today.add(1, 'day').add(1, 'month');
    const effectiveDate = start.format('YYYY-MM-DD');
    await req
      .post(url + '/amendments')
      .set(headers)
      .send({
        effectiveDate,
        rentAmount: 1200,
        paymentDay: 15,
        reason: '双方协商变更',
      })
      .expect(204);
    await app
      .get(ExpenseEngineService)
      .billExpensesUpTo(id, { horizon: start.toDate() });
    expect(
      await expenses.findOneByOrFail({
        masterLeaseId: id,
        periodStart: start.toDate(),
      }),
    ).toMatchObject({
      totalAmount: 1200,
      dueDate: start.date(15).format('YYYY-MM-DD'),
    });
  });

  it('待生效免租及递增变更从下一未出账期执行', async () => {
    enterFixture(app, headers);
    const { id } = await recordContract();
    const engine = app.get(ExpenseEngineService);
    const repo = dataSource.getRepository(Expense);
    const first = today.add(1, 'day');
    await engine.billExpensesUpTo(id, { horizon: first.toDate() });
    await dataSource.getRepository(MasterLease).update(id, {
      nextBillingDate: first.toDate(),
    });
    const effective = first.add(1, 'month');
    const resume = effective.add(12, 'days');
    const path = '/api/v1/staff/master-leases/' + id;
    const req = request(app.getHttpServer());
    await req
      .post(path + '/amendments')
      .set(headers)
      .send({
        effectiveDate: today.format('YYYY-MM-DD'),
        rentStartDate: resume.add(1, 'day').format('YYYY-MM-DD'),
        escalations: [],
        reason: '协商免租',
      })
      .expect(204);
    const amended = await dataSource
      .getRepository(MasterLease)
      .findOneByOrFail({ id });
    const change = amended.rentChanges?.[0];
    if (!change) throw new Error('协商变更记录未写入');
    expect(change.effectiveDate).toBe(effective.format('YYYY-MM-DD'));
    await req
      .patch(path + '/amendments/' + change.id)
      .set(headers)
      .send({
        rentStartDate: resume.format('YYYY-MM-DD'),
        escalations: [{ startCycle: 2, type: 'AMOUNT', value: 150 }],
        reason: '更正变更录入',
        revision: change.revision ?? 0,
      })
      .expect(204);

    await engine.billExpensesUpTo(id, { horizon: effective.toDate() });
    expect(await repo.countBy({ masterLeaseId: id })).toBe(1);
    await engine.billExpensesUpTo(id, { horizon: resume.toDate() });
    expect(
      await repo.find({
        where: { masterLeaseId: id },
        order: { periodStart: 'ASC' },
      }),
    ).toMatchObject([
      { periodStart: first.format('YYYY-MM-DD'), totalAmount: 1000 },
      { periodStart: resume.format('YYYY-MM-DD'), totalAmount: 1150 },
    ]);

    const later = resume.add(1, 'month');
    await req
      .post(path + '/amendments')
      .set(headers)
      .send({
        effectiveDate: later.format('YYYY-MM-DD'),
        escalations: [],
        reason: '协商取消递增',
      })
      .expect(204);
    await engine.billExpensesUpTo(id, { horizon: later.toDate() });
    expect(
      await repo.findOneByOrFail({
        masterLeaseId: id,
        periodStart: later.toDate(),
      }),
    ).toMatchObject({ totalAmount: 1000 });
  });

  it('起收租日更正预览重划账期，保留已结清原单并追溯租金递增差额', async () => {
    enterFixture(app, headers);
    const { id } = await recordContract();
    const engine = app.get(ExpenseEngineService);
    const repo = dataSource.getRepository(Expense);
    const first = today.add(1, 'day');
    const revised = first.add(4, 'days');
    const second = revised.add(1, 'month');
    await engine.billExpensesUpTo(id, { horizon: first.toDate() });
    const original = await repo.findOneByOrFail({ masterLeaseId: id });
    const req = request(app.getHttpServer());
    const path = '/api/v1/staff/master-leases/' + id;
    const contract = await req.get(path).set(headers).expect(200);
    const input = {
      rentStartDate: revised.format('YYYY-MM-DD'),
      rentAmount: 1000,
      paymentDay: 9,
      escalations: [{ startCycle: 1, type: 'AMOUNT', value: 150 }],
      reason: '按线下合同核对免租期和递增',
      revision: contract.body.data.updatedAt,
    };
    const beforePaid = await req
      .post(path + '/corrections/preview')
      .set(headers)
      .send(input)
      .expect(200);
    await req
      .post('/api/v1/staff/expenses/' + original.id + '/pay')
      .set(headers)
      .send({ amount: 1000, method: 'CASH', requestId: randomUUID() })
      .expect(201);
    await req
      .post(path + '/corrections')
      .set(headers)
      .send({ ...input, previewToken: beforePaid.body.data.token })
      .expect(409);
    const preview = await req
      .post(path + '/corrections/preview')
      .set(headers)
      .send(input)
      .expect(200);
    expect(preview.body.data.periods).toEqual([
      {
        expenseId: original.id,
        previousStart: first.format('YYYY-MM-DD'),
        previousEnd: first
          .add(1, 'month')
          .subtract(1, 'day')
          .format('YYYY-MM-DD'),
        previousAmount: 1000,
        proposedStart: revised.format('YYYY-MM-DD'),
        proposedEnd: second.subtract(1, 'day').format('YYYY-MM-DD'),
        proposedAmount: 1150,
        difference: 150,
      },
    ]);
    await req
      .post(path + '/corrections')
      .set(headers)
      .send({ ...input, previewToken: preview.body.data.token })
      .expect(204);
    expect(await repo.findOneByOrFail({ id: original.id })).toMatchObject({
      totalAmount: 1000,
      paidAmount: 1000,
      status: 'PAID',
      periodStart: first.format('YYYY-MM-DD'),
    });
    const difference = await repo.findOneOrFail({
      where: { adjustsExpenseId: original.id },
      relations: { items: true },
    });
    expect(difference).toMatchObject({ totalAmount: 150, status: 'UNPAID' });
    expect(difference.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          periodStart: first.format('YYYY-MM-DD'),
          amount: -1000,
        }),
        expect.objectContaining({
          periodStart: revised.format('YYYY-MM-DD'),
          amount: 1150,
        }),
      ]),
    );
    await engine.billExpensesUpTo(id, { horizon: second.toDate() });
    expect(await repo.countBy({ masterLeaseId: id })).toBe(3);
    expect(
      await repo.findOneByOrFail({
        masterLeaseId: id,
        periodStart: second.toDate(),
      }),
    ).toMatchObject({ totalAmount: 1150 });

    const current = await req.get(path).set(headers).expect(200);
    await req
      .post(path + '/corrections')
      .set(headers)
      .send({
        ...input,
        revision: current.body.data.updatedAt,
        escalations: [{ startCycle: 1, type: 'AMOUNT', value: 200 }],
      })
      .expect(204);
    const correctedDifference = await repo.findOneOrFail({
      where: { id: difference.id },
      relations: { items: true },
    });
    expect(correctedDifference.totalAmount).toBe(150);
    const bills = await repo.findBy({ masterLeaseId: id });
    expect(bills.filter((row) => row.totalAmount === 50)).toHaveLength(2);
    expect(bills.reduce((sum, row) => sum + row.totalAmount, 0)).toBe(2400);
  });

  it.each([-1, 4])(
    '起收租日移动 %i 天再还原，保留出账期数、净额和下次出账日',
    async (offset) => {
      enterFixture(app, headers);
      const { id, payload } = await recordContract();
      const repo = dataSource.getRepository(Expense);
      const contracts = dataSource.getRepository(MasterLease);
      const req = request(app.getHttpServer());
      const path = '/api/v1/staff/master-leases/' + id;
      const origin = startOfDay(payload.rentStartDate);
      await app
        .get(ExpenseEngineService)
        .billExpensesUpTo(id, { horizon: origin.toDate() });
      const initial = await contracts.findOneByOrFail({ id });
      for (const date of [origin.add(offset, 'day'), origin]) {
        const current = (await req.get(path).set(headers).expect(200)).body
          .data;
        const input = {
          revision: current.updatedAt,
          paymentDay: current.paymentDay,
          rentAmount: 1000,
          rentStartDate: date.format('YYYY-MM-DD'),
          reason: '核对起收租日',
        };
        const preview = await req
          .post(path + '/corrections/preview')
          .set(headers)
          .send(input)
          .expect(200);
        await req
          .post(path + '/corrections')
          .set(headers)
          .send({ ...input, previewToken: preview.body.data.token })
          .expect(204);
        const rows = await repo.findBy({ masterLeaseId: id });
        expect(rows.filter((row) => !row.adjustsExpenseId)).toHaveLength(1);
        expect(rows.reduce((sum, row) => sum + row.totalAmount, 0)).toBe(1000);
        expect(
          startOfDay(
            (await contracts.findOneByOrFail({ id })).nextBillingDate!,
          ).format('YYYY-MM-DD'),
        ).toBe(date.add(1, 'month').format('YYYY-MM-DD'));
      }
      expect((await contracts.findOneByOrFail({ id })).nextBillingDate).toEqual(
        initial.nextBillingDate,
      );
      for (let i = 0; i < 2; i++)
        await app
          .get(ExpenseEngineService)
          .billExpensesUpTo(id, { horizon: origin.add(1, 'month').toDate() });
      expect(
        (await repo.findBy({ masterLeaseId: id }))
          .filter((row) => !row.adjustsExpenseId)
          .map((row) => row.totalAmount),
      ).toEqual([1000, 1000]);
      expect((await contracts.findOneByOrFail({ id })).nextBillingDate).toEqual(
        origin.add(2, 'month').format('YYYY-MM-DD'),
      );
    },
  );

  it('拿房合同下期上调押金，原押金付款和原单保留', async () => {
    enterFixture(app, headers);
    const { id } = await recordContract(1000);
    const req = request(app.getHttpServer());
    const expenses = dataSource.getRepository(Expense);
    const original = await expenses.findOneByOrFail({
      masterLeaseId: id,
      source: ExpenseSource.DEPOSIT,
    });
    await req
      .post(`/api/v1/staff/expenses/${original.id}/pay`)
      .set(headers)
      .send({
        amount: 1000,
        method: 'CASH',
        requestId: randomUUID(),
      })
      .expect(201);
    const engine = app.get(ExpenseEngineService);
    const origin = today.add(1, 'day');
    await engine.billExpensesUpTo(id, { horizon: origin.toDate() });
    const date = origin.add(1, 'month');
    const path = '/api/v1/staff/master-leases/' + id;
    await req
      .post(path + '/amendments')
      .set(headers)
      .send({
        effectiveDate: today.format('YYYY-MM-DD'),
        rentCycle: 'MONTHLY',
        depositAmount: 1500,
        endDate: today.add(2, 'year').format('YYYY-MM-DD'),
        reason: '协商变更',
      })
      .expect(204);
    await engine.billExpensesUpTo(id, { horizon: date.toDate() });
    expect(
      await expenses.findOneByOrFail({
        masterLeaseId: id,
        source: ExpenseSource.CONTRACT,
        periodStart: date.toDate(),
      }),
    ).toMatchObject({ totalAmount: 1000 });
    expect(await expenses.findOneByOrFail({ id: original.id })).toMatchObject({
      totalAmount: 1000,
      paidAmount: 1000,
    });
    const additional = await expenses.findOneByOrFail({
      adjustsExpenseId: original.id,
    });
    expect(additional).toMatchObject({ totalAmount: 500, paidAmount: 0 });
    const deposits = dataSource.getRepository(LandlordDeposit);
    expect(await deposits.findOneByOrFail({ masterLeaseId: id })).toMatchObject(
      { amount: 1500, paidAmount: 1000 },
    );
    await req
      .post(`/api/v1/staff/expenses/${additional.id}/pay`)
      .set(headers)
      .send({
        amount: 500,
        method: 'CASH',
        requestId: randomUUID(),
      })
      .expect(201);
    expect(await deposits.findOneByOrFail({ masterLeaseId: id })).toMatchObject(
      { amount: 1500, paidAmount: 1500 },
    );
    const contract = await req.get(path).set(headers).expect(200);
    await req
      .post(path + '/corrections')
      .set(headers)
      .send({
        revision: contract.body.data.updatedAt,
        rentAmount: 1000,
        paymentDay: contract.body.data.paymentDay,
        depositAmount: 800,
        reason: '更正原始押金',
      })
      .expect(204);
    expect(await deposits.findOneByOrFail({ masterLeaseId: id })).toMatchObject(
      { amount: 1500, paidAmount: 1500 },
    );
    expect(await expenses.countBy({ adjustsExpenseId: original.id })).toBe(1);
  });

  it('未付租金调减先冲抵原单，恢复原价时只补差，不产生现金', async () => {
    enterFixture(app, headers);
    const { id } = await recordContract();
    const repo = dataSource.getRepository(Expense);
    const path = '/api/v1/staff/master-leases/' + id;
    const req = request(app.getHttpServer());
    await app
      .get(ExpenseEngineService)
      .billExpensesUpTo(id, { horizon: today.add(1, 'day').toDate() });
    const original = await repo.findOneByOrFail({ masterLeaseId: id });
    for (const rentAmount of [800, 1000]) {
      const current = (await req.get(path).set(headers).expect(200)).body.data;
      await req
        .post(path + '/corrections')
        .set(headers)
        .send({
          rentAmount,
          paymentDay: current.paymentDay,
          revision: current.updatedAt,
          reason: '核对单价',
        })
        .expect(204);
      const rows = await repo.findBy({ masterLeaseId: id });
      expect(
        rows.reduce(
          (sum, row) =>
            sum + row.totalAmount - row.paidAmount - row.settlementOffsetAmount,
          0,
        ),
      ).toBe(rentAmount);
      expect(
        rows.filter(
          (row) =>
            row.status === ExpenseStatus.REFUND_PENDING || row.paidAmount,
        ),
      ).toHaveLength(0);
      expect(await repo.findOneByOrFail({ id: original.id })).toMatchObject({
        totalAmount: 1000,
        settlementOffsetAmount: 200,
      });
    }
  });

  it('拿房合同到期日缩短、延长和恢复按已入账净额补差', async () => {
    enterFixture(app, headers);
    const { id, payload } = await recordContract();
    const req = request(app.getHttpServer());
    const path = '/api/v1/staff/master-leases/' + id;
    await app
      .get(ExpenseEngineService)
      .billExpensesUpTo(id, { horizon: today.add(1, 'day').toDate() });
    const repo = dataSource.getRepository(Expense);
    const original = await repo.findOneByOrFail({ masterLeaseId: id });
    await req
      .post('/api/v1/staff/expenses/' + original.id + '/pay')
      .set(headers)
      .send({ amount: 1000, method: 'CASH', requestId: randomUUID() })
      .expect(201);
    const net = async () =>
      (await repo.findBy({ masterLeaseId: id })).reduce(
        (sum, row) => sum + Math.round(100 * row.totalAmount),
        0,
      );
    const correctEnd = async (endDate: string) => {
      const contract = (await req.get(path).set(headers).expect(200)).body.data;
      await req
        .post(path + '/corrections')
        .set(headers)
        .send({
          revision: contract.updatedAt,
          paymentDay: contract.paymentDay,
          rentAmount: 1000,
          endDate,
          reason: '核对租期',
        })
        .expect(204);
    };
    const short = today.add(10, 'day').format('YYYY-MM-DD');
    await correctEnd(short);
    const shortened = await net();
    expect(shortened).toBeLessThan(100000);
    await correctEnd(today.add(15, 'day').format('YYYY-MM-DD'));
    expect(await net()).toBeGreaterThan(shortened);
    await correctEnd(short);
    expect(await net()).toBe(shortened);
    await correctEnd(payload.endDate);
    expect(await net()).toBe(100000);
    expect(await repo.findOneByOrFail({ id: original.id })).toMatchObject({
      paidAmount: 1000,
      totalAmount: 1000,
    });
  });

  it.each([false, true])(
    '拿房合同待生效变更可更正及撤销，撤销=%s',
    async (cancel) => {
      enterFixture(app, headers);
      const { id } = await recordContract();
      const req = request(app.getHttpServer());
      const path = '/api/v1/staff/master-leases/' + id;
      const repo = dataSource.getRepository(MasterLease);
      const original = await repo.findOneByOrFail({ id });
      const engine = app.get(ExpenseEngineService);
      const effectiveDate = engine.nextRentAmendmentDate(
        original,
        today.format('YYYY-MM-DD'),
      );
      const endDate = today.add(7, 'month').format('YYYY-MM-DD');
      await req
        .post(path + '/amendments')
        .set(headers)
        .send({
          effectiveDate: today.format('YYYY-MM-DD'),
          rentAmount: 900,
          depositAmount: 0,
          endDate,
          reason: '双方确认',
        })
        .expect(204);
      const change = (await repo.findOneByOrFail({ id })).rentChanges![0];
      const mutation = path + '/amendments/' + change.id;
      await req
        .patch(mutation)
        .set(headers)
        .send({
          revision: 0,
          rentAmount: 850,
          reason: '更正租金并取消待生效的期限修改',
        })
        .expect(204);
      const corrected = await repo.findOneByOrFail({ id });
      expect(corrected.endDate).toEqual(original.endDate);
      expect(corrected.rentChanges![0]).toMatchObject({
        effectiveDate,
        revision: 1,
        rentAmount: 850,
        previousRevisions: [{ rentAmount: 900, endDate }],
      });
      if (cancel) {
        await req
          .post(mutation + '/cancel')
          .set(headers)
          .send({ revision: 1 })
          .expect(204);
        const restored = await repo.findOneByOrFail({ id });
        expect(restored.rentChanges![0].cancelledAt).toBeTruthy();
      }
      await engine.billExpensesUpTo(id, {
        horizon: startOfDay(effectiveDate).toDate(),
      });
      expect(
        await dataSource.getRepository(Expense).findOneByOrFail({
          masterLeaseId: id,
          source: ExpenseSource.CONTRACT,
          periodStart: startOfDay(effectiveDate).toDate(),
        }),
      ).toMatchObject({ totalAmount: cancel ? 1000 : 850 });
      await req
        .post(mutation + '/cancel')
        .set(headers)
        .send({ revision: cancel ? 2 : 1 })
        .expect(409);
    },
  );

  it('未接管不能出租，重复确认保留首次接管时间', async () => {
    enterFixture(app, headers);
    const f = await recordContract(0, false);
    const req = request(app.getHttpServer());
    const url = '/api/v1/staff/master-leases/' + f.id;
    const apartment = () =>
      req
        .get('/api/v1/staff/apartments/' + f.apartmentId)
        .set(headers)
        .expect(200);
    expect(f.result).toMatchObject({
      status: 'ACTIVE',
      performanceStatus: 'AWAITING_TAKEOVER',
      exitProgress: 'NONE',
    });
    expect((await apartment()).body.data).toMatchObject({
      status: 'PREPARING',
      canRent: false,
    });
    await req
      .post(url + '/takeover')
      .set(headers)
      .expect(204);
    const first = (await req.get(url).set(headers).expect(200)).body.data;
    await req
      .post(url + '/takeover')
      .set(headers)
      .expect(204);
    expect((await req.get(url).set(headers)).body.data).toMatchObject({
      takenOverAt: first.takenOverAt,
      performanceStatus: 'OPERATING',
    });
    expect((await apartment()).body.data).toMatchObject({
      status: 'OPERATING',
      canRent: true,
    });
  });

  it('房东押金应付与实付归入押金台账，经营收付不计押金', async () => {
    enterFixture(app, headers);
    const { id, apartmentId } = await recordContract(1000);
    const req = request(app.getHttpServer());
    const result = await req
      .get('/api/v1/staff/expenses')
      .query({ masterLeaseId: id, source: ExpenseSource.DEPOSIT })
      .set(headers)
      .expect(200);
    const deposit = result.body.data.items[0];
    const period = deposit.dueDate.slice(0, 7);
    const detail = () =>
      req
        .get('/api/v1/staff/ledger/apartments/' + apartmentId)
        .query({ period })
        .set(headers)
        .expect(200);
    const before = (await detail()).body.data;
    expect(before.billProgress.payable).toBe(
      before.payable - before.expectedPayable,
    );
    expect(before.billProgress.paid).toBe(0);
    const payment = await req
      .post('/api/v1/staff/expenses/' + deposit.id + '/pay')
      .set(headers)
      .send({ requestId: randomUUID(), method: 'CASH', amount: 600 })
      .expect(201);
    const [stored] = await dataSource.query<{ instant: Date }[]>(
      `SELECT "createdAt" AT TIME ZONE 'UTC' AS instant FROM disbursements WHERE id=$1`,
      [payment.body.data.id],
    );
    const since = (date: Date) =>
      masterPaymentSince(dataSource.manager, id, date);
    expect(await since(stored.instant)).toEqual({ id: payment.body.data.id });
    expect(await since(new Date(stored.instant.getTime() + 1))).toBeNull();
    expect((await detail()).body.data).toMatchObject({
      grossProfit: before.grossProfit,
      paid: 0,
      landlordDepositNet: before.landlordDepositNet + 600,
      billProgress: { paid: 0, payable: before.billProgress.payable },
    });
    await req
      .post('/api/v1/staff/disbursements/' + payment.body.data.id + '/reverse')
      .set(headers)
      .send({ note: '撤销房东押金付款' })
      .expect(201);
    expect((await detail()).body.data).toMatchObject({
      paid: 0,
      landlordDepositNet: before.landlordDepositNet,
      billProgress: before.billProgress,
    });
  });

  it('公寓水费走手工应付，付款记录归入水电汇总', async () => {
    enterFixture(app, headers);
    const { apartmentId, id } = await recordContract();
    const req = request(app.getHttpServer());
    await req
      .post('/api/v1/staff/utility-statements/contract/' + id)
      .set(headers)
      .expect(404);
    await req.post('/api/v1/staff/expenses/generate').set(headers).expect(404);
    const created = await req
      .post('/api/v1/staff/expenses/manual')
      .set(headers)
      .send({
        apartmentId,
        expenseCategory: '水费',
        expenseType: '水电费用',
        amount: 68.03,
        occurredDate: today.format('YYYY-MM-DD'),
        paid: false,
      })
      .expect(201);
    expect(created.body.data).toMatchObject({
      apartmentId,
      masterLeaseId: null,
      source: 'MANUAL',
      totalAmount: 68.03,
      status: 'UNPAID',
    });
    await req
      .post('/api/v1/staff/expenses/' + created.body.data.id + '/pay')
      .set(headers)
      .send({
        requestId: randomUUID(),
        amount: 68.03,
        method: 'BANK_TRANSFER',
        paidAt: today.toISOString(),
      })
      .expect(201);
    const summary = await req
      .get('/api/v1/staff/expenses/summary')
      .query({ apartmentId, period: today.format('YYYY-MM') })
      .set(headers)
      .expect(200);
    expect(summary.body.data).toMatchObject({
      utility: { paid: '68.03' },
      other: { paid: '0.00' },
    });
  });

  it('签约同时确认接管后房间可出租，旧端点不再受理', async () => {
    enterFixture(app, headers);
    const fixture = await recordContract();
    expect(fixture.result.status).toBe(MasterLeaseStatus.ACTIVE);
    expect(fixture.result).not.toHaveProperty('deliveryDate');
    expect(
      await dataSource
        .getRepository(Apartment)
        .findOneByOrFail({ id: fixture.apartmentId }),
    ).toMatchObject({
      status: ApartmentStatus.OPERATING,
      currentMasterLeaseId: fixture.id,
    });
    expect(
      await dataSource
        .getRepository(Room)
        .findOneByOrFail({ apartmentId: fixture.apartmentId }),
    ).toMatchObject({ status: RoomStatus.VACANT });
    for (const action of ['activate', 'void', 'renew']) {
      await request(app.getHttpServer())
        .post(`/api/v1/staff/master-leases/${fixture.id}/${action}`)
        .set(headers)
        .send({})
        .expect(404);
    }
    await request(app.getHttpServer())
      .post(`/api/v1/staff/apartments/${fixture.apartmentId}/deliver`)
      .set(headers)
      .expect(404);
    await request(app.getHttpServer())
      .post('/api/v1/staff/master-leases')
      .set(headers)
      .send(fixture.payload)
      .expect(400);
  });

  it('上海零点仅流转昨天结束的合同，重复执行只发一次到期事件', async () => {
    enterFixture(app, headers);
    const service = app.get(ExpireMasterLeasesService);
    const contracts = dataSource.getRepository(MasterLease);
    const events = dataSource.getRepository(OutboxEvent);
    const midnight = new Date(today.format('YYYY-MM-DD') + 'T00:00:00+08:00');
    for (const offset of [-1, 0, 1]) {
      const { id } = await recordContract();
      await contracts.update(id, {
        startDate: today.subtract(1, 'year').toDate(),
        endDate: today.add(offset, 'day').toDate(),
      });
      expect(
        (
          await service.expireMasterLeases(
            businessDateStart(new Date(midnight.getTime() - 1)),
          )
        ).masterLeaseIds,
      ).toEqual([]);
      const expired = offset < 0;
      expect(
        (await service.expireMasterLeases(businessDateStart(midnight)))
          .masterLeaseIds,
      ).toEqual(expired ? [id] : []);
      expect(
        (await service.expireMasterLeases(businessDateStart(midnight)))
          .masterLeaseIds,
      ).toEqual([]);
      expect((await contracts.findOneByOrFail({ id })).status).toBe(
        expired ? MasterLeaseStatus.EXPIRED : MasterLeaseStatus.ACTIVE,
      );
      expect(
        await events.countBy({
          aggregateId: id,
          eventType: DomainEventType.MasterLeaseExpired,
        }),
      ).toBe(expired ? 1 : 0);
    }
  });

  it('到期后可录入新合同，旧合同终止不能清空新合同或释放其房间', async () => {
    enterFixture(app, headers);
    const originalStart = today
      .subtract(1, 'month')
      .startOf('month')
      .format('YYYY-MM-DD');
    const fixture = await recordContract(0, true, originalStart, {
      startDate: originalStart,
      paymentDay: 1,
    });
    await dataSource.getRepository(MasterLease).update(fixture.id, {
      endDate: today.subtract(1, 'day').toDate(),
    });
    await app.get(ExpireMasterLeasesService).expireMasterLeases(today.toDate());
    expect(
      await dataSource
        .getRepository(Apartment)
        .findOneByOrFail({ id: fixture.apartmentId }),
    ).toMatchObject({ status: ApartmentStatus.OPERATING, canRent: false });
    await expect(
      app.get(ApartmentsService).assertApartmentRentable(fixture.apartmentId),
    ).rejects.toThrow('拿房合同尚未生效或已到期');
    const meters = '/api/v1/staff/utility-meters/';
    for (const value of [10, 20]) {
      const dial = { value, price: value === 10 ? undefined : 1 };
      await request(app.getHttpServer())
        .post(meters + fixture.id)
        .set(headers)
        .send({
          day: today.subtract(1, 'day').format('YYYY-MM-DD'),
          water: dial,
          power: dial,
        })
        .expect(201);
    }
    const meterPath = meters + fixture.id;
    const api = request(app.getHttpServer());
    const [reading] = (await api.get(meterPath).set(headers).expect(200)).body
      .data.records;
    const confirmed = await api
      .post(meterPath + '/confirm')
      .set(headers)
      .send({ readingId: reading.id, amount: 20 })
      .expect(201);
    await api
      .post('/api/v1/staff/expenses/' + confirmed.body.data.id + '/pay')
      .set(headers)
      .send({ requestId: randomUUID(), amount: 20, method: 'CASH' })
      .expect(201);
    const expenses = dataSource.getRepository(Expense);
    const previousBills = () =>
      expenses.find({
        where: [
          { masterLeaseId: fixture.id },
          { utilityContractId: fixture.id },
        ],
        order: { id: 'ASC' },
      });
    const previous = await previousBills();
    expect(previous).toContainEqual(
      expect.objectContaining({
        id: confirmed.body.data.id,
        totalAmount: 20,
        paidAmount: 20,
      }),
    );
    // 递增从合同开始日计期。月初签约时当日就是第一期，次月已进入第二期。
    const first =
      today.date() === 1 ? today : today.add(1, 'month').startOf('month');
    const second = first.add(1, 'month');
    const successor = await request(app.getHttpServer())
      .post('/api/v1/staff/master-leases')
      .set(headers)
      .send({
        ...fixture.payload,
        startDate: today.format('YYYY-MM-DD'),
        confirmTakeover: false,
        rentStartDate: first.format('YYYY-MM-DD'),
        escalations: [{ startCycle: 2, type: 'AMOUNT', value: 150 }],
      })
      .expect(201);
    expect(successor.body.data).toMatchObject({
      performanceStatus: 'OPERATING',
      exitProgress: 'NONE',
    });
    const renewedId = successor.body.data.id;
    const engine = app.get(ExpenseEngineService);
    for (let attempt = 0; attempt < 2; attempt++)
      await engine.billExpensesUpTo(renewedId, { horizon: second.toDate() });
    expect(
      await expenses.find({
        where: { masterLeaseId: renewedId, source: ExpenseSource.CONTRACT },
        order: { periodStart: 'ASC' },
      }),
    ).toMatchObject([
      { periodStart: first.format('YYYY-MM-DD'), totalAmount: 1000 },
      { periodStart: second.format('YYYY-MM-DD'), totalAmount: 1150 },
    ]);
    expect(await previousBills()).toEqual(previous);
    const continued = await request(app.getHttpServer())
      .get(meters + successor.body.data.id)
      .set(headers)
      .expect(200);
    expect(continued.body.data).toMatchObject({
      base: { power: 20, water: 20 },
      records: [],
    });
    expect(successor.body.data.id).not.toBe(fixture.id);
    // 旧表从 20 走到 25，换表后从 0 走到 4，续签首期用量应为 9。
    const nextPath = meters + successor.body.data.id;
    const transition = {
      kind: 'REPLACEMENT',
      oldFinalValue: 25,
      newInitialValue: 0,
      reason: '接管换表',
    };
    await request(app.getHttpServer())
      .post(nextPath)
      .set(headers)
      .send({
        day: today.format('YYYY-MM-DD'),
        water: { value: 4, price: 2, transition },
        power: { value: 30, price: 1 },
      })
      .expect(201);
    const next = await request(app.getHttpServer())
      .get(nextPath)
      .set(headers)
      .expect(200);
    expect(next.body.data.records).toMatchObject([
      {
        water: { start: 20, usage: 9, transition },
        power: { start: 20, usage: 10 },
        estimate: 28,
      },
    ]);
    const prior = await request(app.getHttpServer())
      .get(meters + fixture.id)
      .set(headers)
      .expect(200);
    expect(prior.body.data.records).toMatchObject([
      { water: { value: 20 }, power: { value: 20 }, estimate: 20 },
    ]);
    expect(
      await dataSource
        .getRepository(MasterLease)
        .findOneByOrFail({ id: fixture.id }),
    ).toMatchObject({
      status: MasterLeaseStatus.EXPIRED,
      performanceStatus: 'ENDED',
    });
    await expect(
      app
        .get(ApartmentManagementService)
        .exit(fixture.id, new Date(), 0, 0, '0'.repeat(64)),
    ).rejects.toThrow('合同已结束');
    await expect(
      dataSource.transaction((manager) =>
        app.get(ApartmentManagementService).restore(manager, fixture.result),
      ),
    ).rejects.toThrow('公寓已由新合同接管');
    expect(
      await dataSource
        .getRepository(Apartment)
        .findOneByOrFail({ id: fixture.apartmentId }),
    ).toMatchObject({
      status: ApartmentStatus.OPERATING,
      currentMasterLeaseId: successor.body.data.id,
    });
  });

  it('退出后更正押金，保留退出收支和已提前出账的租金', async () => {
    enterFixture(app, headers);
    const { id } = await recordContract();
    const path = '/api/v1/staff/master-leases/' + id;
    const req = request(app.getHttpServer());
    await app
      .get(ExpenseEngineService)
      .billExpensesUpTo(id, { horizon: today.toDate() });
    const repo = dataSource.getRepository(Expense);
    const original = await repo.findOneByOrFail({ masterLeaseId: id });
    await req
      .post(path + '/exit')
      .set(headers)
      .send({
        previewToken: (
          await req
            .get(path + '/exit/preview')
            .set(headers)
            .expect(200)
        ).body.data.token,
        exitedAt: new Date().toISOString(),
        income: 125,
        expense: 30,
      })
      .expect(204);
    const lease = (await req.get(path).set(headers).expect(200)).body.data;
    const input = {
      rentAmount: 1000,
      paymentDay: lease.paymentDay,
      revision: lease.updatedAt,
      depositAmount: 200,
      reason: '核对合同押金',
    };
    const result = (
      await req
        .post(path + '/corrections/preview')
        .set(headers)
        .send(input)
        .expect(200)
    ).body.data;
    expect(result).toMatchObject({ periods: [], depositDifference: 0 });
    await req
      .post(path + '/corrections')
      .set(headers)
      .send({ ...input, previewToken: result.token })
      .expect(204);
    expect(await repo.findBy({ masterLeaseId: id })).toEqual([original]);
    expect(
      await dataSource.getRepository(MasterLease).findOneByOrFail({ id }),
    ).toMatchObject({ exitIncome: 125, exitExpense: 30 });
  });

  it('合同期内可终止，公寓与房间同步退出经营，保留原押金和应付', async () => {
    enterFixture(app, headers);
    const fixture = await recordContract(1000);
    const masterLeaseId = fixture.id;
    const expense = await dataSource.manager.findOneByOrFail(Expense, {
      masterLeaseId,
      source: ExpenseSource.DEPOSIT,
    });
    await request(app.getHttpServer())
      .post(`/api/v1/staff/expenses/${expense.id}/pay`)
      .set(headers)
      .send({ amount: 600, method: 'CASH', requestId: randomUUID() })
      .expect(201);
    const balances = async () => {
      const deposit = await dataSource.manager.findOneByOrFail(
        LandlordDeposit,
        { masterLeaseId },
      );
      return {
        deposit,
        transactions: await dataSource.manager.findBy(
          LandlordDepositTransaction,
          { landlordDepositId: deposit.id },
        ),
        expenses: await dataSource.manager.find(Expense, {
          where: { masterLeaseId },
          order: { id: 'ASC' },
        }),
      };
    };
    const before = await balances();
    expect(before.deposit.paidAmount).toBe(600);
    expect(before.transactions).toHaveLength(1);
    expect(before.expenses).toContainEqual(
      expect.objectContaining({
        id: expense.id,
        paidAmount: 600,
        status: ExpenseStatus.UNPAID,
      }),
    );
    await request(app.getHttpServer())
      .post(`/api/v1/staff/master-leases/${fixture.id}/exit`)
      .set(headers)
      .send({
        previewToken: (
          await app.get(ApartmentManagementService).previewExit(fixture.id)
        ).token,
        exitedAt: new Date().toISOString(),
        income: 125,
        expense: 30,
      })
      .expect(204);
    expect(
      await dataSource
        .getRepository(MasterLease)
        .findOneByOrFail({ id: fixture.id }),
    ).toMatchObject({
      status: MasterLeaseStatus.TERMINATED,
      exitIncome: 125,
      exitExpense: 30,
      exitProgress: 'COMPLETED',
    });
    expect(await balances()).toEqual(before);
    const req = request(app.getHttpServer());
    const path = '/api/v1/staff/master-leases/' + masterLeaseId;
    const lease = (await req.get(path).set(headers).expect(200)).body.data;
    const correction = {
      rentAmount: lease.rentAmount,
      paymentDay: lease.paymentDay,
      revision: lease.updatedAt,
      depositAmount: 500,
      reason: '退出后核对原押金',
    };
    const preview = (
      await req
        .post(path + '/corrections/preview')
        .set(headers)
        .send(correction)
        .expect(200)
    ).body.data;
    expect(preview).toMatchObject({ periods: [], depositDifference: -500 });
    await req
      .post(path + '/corrections')
      .set(headers)
      .send({ ...correction, previewToken: preview.token })
      .expect(204);
    const after = await balances();
    expect(after.deposit).toMatchObject({ amount: 500, paidAmount: 600 });
    expect(after.transactions).toEqual(before.transactions);
    expect(after.expenses).toContainEqual(
      expect.objectContaining({
        adjustsExpenseId: expense.id,
        totalAmount: -500,
      }),
    );
    expect(
      await dataSource.manager.findOneByOrFail(MasterLease, {
        id: masterLeaseId,
      }),
    ).toMatchObject({ exitIncome: 125, exitExpense: 30 });

    expect(await dataSource.manager.countBy(Checkout, { masterLeaseId })).toBe(
      0,
    );
    expect(
      await dataSource
        .getRepository(Apartment)
        .findOneByOrFail({ id: fixture.apartmentId }),
    ).toMatchObject({
      status: ApartmentStatus.CLOSED,
      currentMasterLeaseId: null,
    });
    expect(
      await dataSource
        .getRepository(Room)
        .findOneByOrFail({ apartmentId: fixture.apartmentId }),
    ).toMatchObject({ status: RoomStatus.EXITED });
  });

  it('总表估算与应付差额须说明，跨月仅能改最近一期且租客原单不动', async () => {
    enterFixture(app, headers);
    const last = today
      .subtract(1, 'month')
      .startOf('month')
      .format('YYYY-MM-DD');
    const day = today.format('YYYY-MM-DD');
    const { id, apartmentId } = await recordContract(0, true, last, {
      startDate: last,
      paymentDay: 1,
    });
    const api = request(app.getHttpServer());
    const path = '/api/v1/staff/utility-meters/' + id;
    const room = await dataSource
      .getRepository(Room)
      .findOneByOrFail({ apartmentId });
    const tenant = await api
      .post('/api/v1/staff/leases')
      .set(headers)
      .send({
        roomId: room.id,
        tenant: { name: '总表核对', phone: nextPhone() },
        startDate: day,
        endDate: today.add(6, 'month').format('YYYY-MM-DD'),
        rentAmount: 1500,
        rentCycle: 'MONTHLY',
        roomDepositAmount: 1500,
        waterUnitPrice: 4,
        powerUnitPrice: 1,
        initialWaterReading: 0,
        initialPowerReading: 0,
      })
      .expect(201);
    const bills = () =>
      dataSource.query('SELECT * FROM bills WHERE "leaseId"=$1 ORDER BY id', [
        tenant.body.data.id,
      ]);
    const before = await bills();
    expect(before.length).toBeGreaterThan(0);
    const read = async () =>
      (await api.get(path).set(headers).expect(200)).body.data;
    const post = (input: object) => api.post(path).set(headers).send(input);
    await post({
      day: last,
      water: { value: 100 },
      power: { value: 90 },
    }).expect(201);
    const old = {
      day: last,
      water: { value: 120, price: 2.5 },
      power: { value: 100, price: 1 },
    };
    await post(old).expect(201);
    const prior = (await read()).records[0];
    expect(prior.estimate).toBe(60);
    const current = {
      day,
      previousId: prior.id,
      water: { value: 130, price: 2.5 },
      power: { value: 105, price: 1 },
    };
    await post(current).expect(201);
    const latest = (await read()).records[0];
    expect(latest.estimate).toBe(30);
    const confirm = (reason?: string) =>
      api
        .post(path + '/confirm')
        .set(headers)
        .send({ readingId: latest.id, amount: 32, reason });
    const denied = await confirm().expect(400);
    expect(denied.body.message).toContain('差额原因');
    expect((await read()).expenses).toHaveLength(0);
    const paid = await confirm('房东另计公摊').expect(201);
    await api
      .post('/api/v1/staff/expenses/' + paid.body.data.id + '/pay')
      .set(headers)
      .send({ amount: 32, method: 'CASH', requestId: randomUUID() })
      .expect(201);
    const priorState = await read();
    await post({ ...old, previousId: prior.id, reason: '更正旧期' }).expect(
      409,
    );
    expect(await read()).toEqual(priorState);
    await post({
      ...current,
      previousId: latest.id,
      water: { value: 132, price: 2.5 },
      reason: '复核水表',
    }).expect(201);
    const final = await read();
    expect(final.records[0].estimate).toBe(35);
    expect(final.expenses).toMatchObject([
      {
        totalAmount: 32,
        paidAmount: 32,
        note: expect.stringContaining('房东另计公摊'),
      },
    ]);
    expect(await bills()).toEqual(before);
  });

  it('同一空房仅在拿房接管后且经营权未过期时可签', async () => {
    enterFixture(app, headers);
    const day = today.format('YYYY-MM-DD');
    const { id, apartmentId } = await recordContract(0, false, day);
    const room = await dataSource
      .getRepository(Room)
      .findOneByOrFail({ apartmentId });
    const api = request(app.getHttpServer());
    const post = (path: string, data = {}) =>
      api
        .post('/api/v1/staff/' + path)
        .set(headers)
        .send(data);
    const sign = () =>
      post('leases', {
        roomId: room.id,
        tenant: { name: '接管验收', phone: nextPhone() },
        startDate: day,
        endDate: today.add(1, 'month').format('YYYY-MM-DD'),
        rentAmount: 1000,
        rentCycle: 'MONTHLY',
        waterUnitPrice: 4,
        powerUnitPrice: 1,
        roomDepositAmount: 0,
        initialWaterReading: 0,
        initialPowerReading: 0,
      });
    const occupied = () =>
      dataSource.query(
        'SELECT id FROM leases WHERE "roomId"=$1 AND "occupiesRoom"',
        [room.id],
      );
    expect([400, 409]).toContain((await sign()).status);
    expect(await occupied()).toEqual([]);
    await post('master-leases/' + id + '/takeover').expect(204);
    const lease = (await sign().expect(201)).body.data;
    expect(await occupied()).toEqual([{ id: lease.id }]);
    const plan = 'leases/' + lease.id + '/checkout-plan';
    await post(plan, {
      terminateDate: day,
      terminationReason: 'MUTUAL',
    }).expect(201);
    const readings = { finalWaterReading: 0, finalPowerReading: 0 };
    const { netAmount } = (
      await post(plan + '/payment-quote', readings).expect(201)
    ).body.data;
    await post(plan + '/settle', {
      ...readings,
      expectedNetAmount: netAmount,
      paymentAmount: netAmount,
      paymentMethod: 'CASH',
    }).expect(201);
    expect(await occupied()).toEqual([]);
    await dataSource.getRepository(MasterLease).update(id, {
      startDate: today.subtract(1, 'year').toDate(),
      rentStartDate: today.subtract(1, 'year').toDate(),
      endDate: today.subtract(1, 'day').toDate(),
    });
    await app.get(ExpireMasterLeasesService).expireMasterLeases(today.toDate());
    expect(
      (await dataSource.getRepository(MasterLease).findOneByOrFail({ id }))
        .status,
    ).toBe(MasterLeaseStatus.EXPIRED);
    expect([400, 409]).toContain((await sign()).status);
    expect(await occupied()).toEqual([]);
  });
});
