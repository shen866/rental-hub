import { ExpenseEngineService } from '../src/modules/expenses';
import { Expense } from '../src/modules/expenses/entities/expense.entity';
import { MasterLeaseTerminationTaskStatus } from '../src/modules/master-leases/entities/master-lease-termination-task.entity';
import { LeaseCharge } from '../src/modules/bills/entities/lease-charge.entity';
import { Checkout } from '../src/modules/checkouts/entities/checkout.entity';
import { MasterLeaseTerminationTaskRunner } from '../src/modules/master-leases/services/master-lease-termination-task.runner';
import { MasterLeaseTerminationTaskService } from '../src/modules/master-leases/services/master-lease-termination-task.service';
import { BillCategory } from '../src/modules/bills/entities/receivable.types';
import { LeaseFee } from '../src/modules/leases/entities/lease-fee.entity';
import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { businessDateStart, startOfDay } from '../src/common/utils/date.util';
import { Room } from '../src/modules/apartments/entities/room.entity';
import { Tenant } from '../src/modules/tenants/entities/tenant.entity';
import {
  Bill,
  BillSource,
  BillStatus,
} from '../src/modules/bills/entities/bill.entity';
import { Lease } from '../src/modules/leases/entities/lease.entity';
import { Deposit } from '../src/modules/leases/entities/deposit.entity';
import {
  BillingEngineService,
  LeaseChargesService,
} from '../src/modules/bills';
import {
  activateApartment,
  createTestApp,
  createUserAndOrg,
  randomPhone,
} from './helpers';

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
    headers = (await createUserAndOrg(app)).headers;
  });
  afterAll(async () => {
    await app.close();
  });

  /** 签约并结清首期房租，为每个用例建立独立数据。 */
  async function fixture(
    startDate = now.subtract(10, 'day').format('YYYY-MM-DD'),
    legacyAmount = 0,
    paymentAmount?: number,
    fees: { name: string; amount: number }[] = [],
  ) {
    const req = request(app.getHttpServer());
    const apartment = await req
      .post('/api/v1/staff/apartments')
      .set(headers)
      .send({ name: `费用-${randomUUID()}`, address: '测试' })
      .expect(201);
    const apartmentId = apartment.body.data.id as string;
    const masterLeaseId = await activateApartment(app, headers, apartmentId);
    await req
      .post(`/api/v1/staff/apartments/${apartmentId}/rooms/batch`)
      .set(headers)
      .send({ rooms: [{ roomNo: '101' }, { roomNo: '102' }] })
      .expect(201);
    const room = await db
      .getRepository(Room)
      .findOneByOrFail({ apartmentId, roomNo: '101' });
    const tenant = await db
      .getRepository(Tenant)
      .save({ name: '租客', phone: randomPhone() });
    const signed = await req
      .post('/api/v1/staff/leases')
      .set(headers)
      .send({
        roomId: room.id,
        tenantId: tenant.id,
        startDate,
        endDate: now.add(1, 'year').format('YYYY-MM-DD'),
        rentAmount: 1000,
        rentCycle: 'MONTHLY',
        fees,
        waterUnitPrice: 4,
        powerUnitPrice: 0.8,
        roomDepositAmount: 1000,
        keyDepositAmount: legacyAmount,
        initialWaterReading: 0,
        initialPowerReading: 0,
      })
      .expect(201);
    const id = signed.body.data.id as string;
    const initialBills = await db.getRepository(Bill).findBy({ leaseId: id });
    await req
      .post(`/api/v1/staff/leases/${id}/payments`)
      .set(headers)
      .send({
        requestId: randomUUID(),
        amount:
          paymentAmount ??
          initialBills.reduce((sum, bill) => sum + bill.totalAmount, 0),
        method: 'CASH',
      })
      .expect(201);
    return {
      req,
      id,
      masterLeaseId,
      path: `/api/v1/staff/leases/${id}/charges`,
    };
  }

  it('单项收款直接核销费用，其他费用和账期同步保持正确', async () => {
    const f = await fixture(date, 0, 1, [{ name: '管理费', amount: 50 }]);
    const rentBefore = await db
      .getRepository(Bill)
      .findOneByOrFail({ leaseId: f.id, category: BillCategory.RENT });
    const fee = await db
      .getRepository(Bill)
      .findOneByOrFail({ leaseId: f.id, name: '管理费' });
    const paid = await f.req
      .post(`/api/v1/staff/bills/${fee.id}/payments`)
      .set(headers)
      .send({ requestId: randomUUID(), amount: 20, method: 'CASH' })
      .expect(201);
    expect(paid.body.data.billId).toBe(fee.id);
    expect(
      await db.getRepository(Bill).findOneByOrFail({ id: fee.id }),
    ).toMatchObject({ paidAmount: 20, status: 'PARTIAL' });
    expect(
      await db.getRepository(Bill).findOneByOrFail({ id: rentBefore.id }),
    ).toMatchObject({ paidAmount: rentBefore.paidAmount });
    const detail = await f.req
      .get(`/api/v1/staff/bills/${fee.id}`)
      .set(headers)
      .expect(200);
    expect(detail.body.data).not.toHaveProperty('items');
    expect(detail.body.data).toMatchObject({
      category: 'FEE',
      name: '管理费',
      totalAmount: 50,
      collectibleAmount: 30,
    });
    const billingPeriods = await f.req
      .get('/api/v1/staff/bills/billing-periods')
      .query({ leaseId: f.id })
      .set(headers)
      .expect(200);
    expect(billingPeriods.body.data.total).toBe(1);
    expect(billingPeriods.body.data.items[0]).toMatchObject({
      totalAmount: 2050,
      paidAmount: 21,
      collectibleAmount: 2029,
      pendingCount: 0,
    });
    expect(billingPeriods.body.data.items[0].bills).toHaveLength(3);
    const audit = await f.req
      .post(`/api/v1/staff/bills/${fee.id}/adjustments`)
      .set(headers)
      .send({
        revision: detail.body.data.revision,
        reason: '调整管理费',
        amount: 40,
      })
      .expect(201);
    expect(audit.body.data).toMatchObject({
      totalAmount: 40,
      paidAmount: 20,
      status: 'PARTIAL',
    });
    expect(
      await db.query("SELECT to_regclass('public.bill_items') AS name"),
    ).toEqual([{ name: null }]);
  });

  it('账期按交租日月份聚合：同月不同计费日合并、跨年分开、提前出账不改归属', async () => {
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
    const response = await f.req
      .get('/api/v1/staff/bills/billing-periods')
      .query({ leaseId: f.id })
      .set(headers)
      .expect(200);
    const periods = response.body.data.items as Array<{
      billingMonth: string;
      bills: Array<{ id: string }>;
    }>;
    const november = periods.find(
      (period) => period.billingMonth === '2026-11',
    )!;
    expect(november.bills.map((bill) => bill.id)).toEqual(
      expect.arrayContaining([first.id, second.id]),
    );
    expect(november.bills.map((bill) => bill.id)).not.toContain(nextYear.id);
    expect(
      periods
        .find((period) => period.billingMonth === '2027-11')!
        .bills.map((bill) => bill.id),
    ).toEqual([nextYear.id]);
    const filtered = await f.req
      .get('/api/v1/staff/bills')
      .query({ leaseId: f.id, billingMonth: '2027-11' })
      .set(headers)
      .expect(200);
    expect(
      filtered.body.data.items.map((bill: { id: string }) => bill.id),
    ).toEqual([nextYear.id]);
    const filteredPeriods = await f.req
      .get('/api/v1/staff/bills/billing-periods')
      .query({ leaseId: f.id, billingMonth: '2027-11' })
      .set(headers)
      .expect(200);
    expect(filteredPeriods.body.data.items).toHaveLength(1);
    expect(filteredPeriods.body.data.items[0].billingMonth).toBe('2027-11');
  });

  it('水电各自补读数和结清，待抄表不阻塞租金出账，重出只补作废费用', async () => {
    const f = await fixture(date, 0, undefined, [
      { name: '管理费', amount: 50 },
    ]);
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
    expect(water.status).toBe('PENDING');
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
    ).toMatchObject({ totalAmount: 0, status: 'PENDING' });
    await f.req
      .post(`/api/v1/staff/bills/${power.id}/utility-reading`)
      .set(headers)
      .send({ currentReading: 20 })
      .expect(201);
    expect(
      await db.getRepository(Bill).findOneByOrFail({ id: power.id }),
    ).toMatchObject({ totalAmount: 16, status: 'UNPAID' });
    expect((await engine.billUpTo(f.id, { horizon })).billIds).toEqual([]);
    const fee = await db.getRepository(Bill).findOneByOrFail({
      leaseId: f.id,
      source: BillSource.PERIODIC,
      name: '管理费',
    });
    await f.req
      .post(`/api/v1/staff/bills/${fee.id}/void`)
      .set(headers)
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

  it('管理费、网费、其他附加费统一存储及出账，变更不改写历史账单', async () => {
    const fees = [
      { name: '管理费', amount: 50 },
      { name: '网费', amount: 30 },
      { name: '其他附加费', amount: 7 },
    ];
    const f = await fixture(date, 0, undefined, fees);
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
      .expect(200);
    expect(await db.getRepository(LeaseFee).findBy({ leaseId: f.id })).toEqual([
      expect.objectContaining({ name: '网费', amount: 20 }),
    ]);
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

  it('按租约查询历史抄表读数，不混入其他租约', async () => {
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

  it('首月按账期实际天数计费；整月续费幂等；停用不删除旧账单', async () => {
    const f = await fixture();
    await f.req
      .post(`${f.path}/recurring`)
      .set(headers)
      .send({ name: '网费', monthlyAmount: 30, startDate: date })
      .expect(201);
    const lease = await db.getRepository(Lease).findOneByOrFail({ id: f.id });
    const days = startOfDay(lease.startDate)
      .add(1, 'month')
      .diff(startOfDay(lease.startDate), 'day');
    let bills = await db
      .getRepository(Bill)
      .findBy({ leaseId: f.id, source: BillSource.EXTRA });
    expect(bills).toHaveLength(1);
    expect(bills[0].totalAmount).toBe(
      Math.round(((30 * (days - 10)) / days) * 100) / 100,
    );
    await db.transaction((manager) =>
      app
        .get(LeaseChargesService)
        .generate(lease, manager, businessDateStart()),
    );
    bills = await db
      .getRepository(Bill)
      .findBy({ leaseId: f.id, source: BillSource.EXTRA });
    expect(bills).toHaveLength(1);
    const chargeSummary = await f.req.get(f.path).set(headers).expect(200);
    await f.req
      .post(`${f.path}/recurring/${chargeSummary.body.data.charges[0].id}/stop`)
      .set(headers)
      .send({ stopDate: date })
      .expect(201);
    expect(
      await db
        .getRepository(Bill)
        .countBy({ leaseId: f.id, source: BillSource.EXTRA }),
    ).toBe(1);
  });

  it('发放和退还手填数量、押金总额，重试不重复记账', async () => {
    const f = await fixture();
    const issueRequest = {
      quantity: 3,
      amount: 151,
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
      note: '实际退40元',
      requestId: randomUUID(),
    };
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
    expect(chargeSummary.body.data.keyRecords).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: 'RETURN',
          quantity: 1,
          amount: 40,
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
          id: issueRequest.requestId,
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
      .send({ quantity: 0, amount: 112, requestId: randomUUID() })
      .expect(400);
    await f.req
      .post(`${f.path}/keys`)
      .set(headers)
      .send({ ...issueRequest, amount: 200 })
      .expect(400);
  });

  it('已结清单锁定原额，补收和退款独立开单、重放幂等并保留双向关联', async () => {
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
      .expect(400);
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
      .expect(400);
    await f.req
      .post(`/api/v1/staff/bills/${supplementId}/payments`)
      .set(headers)
      .send({ requestId: randomUUID(), amount: 200, method: 'CASH' })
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
    const f = await fixture();
    const fee = await f.req
      .post(`${f.path}/incidental`)
      .set(headers)
      .send({ requestId: randomUUID(), name: '服务费', amount: 100, date })
      .expect(201);
    const id = fee.body.data.id as string;
    const path = `/api/v1/staff/bills/${id}/differences`;
    const input = {
      requestId: randomUUID(),
      revision: fee.body.data.revision,
      type: 'REFUND',
      amount: 100,
      reason: '服务取消',
    };
    await f.req.post(path).set(headers).send(input).expect(400);
    await f.req
      .post(`/api/v1/staff/bills/${id}/payments`)
      .set(headers)
      .send({
        requestId: randomUUID(),
        amount: 70,
        discountAmount: 30,
        method: 'CASH',
      })
      .expect(201);
    await f.req.post(path).set(headers).send(input).expect(400);
    await f.req
      .post(path)
      .set(headers)
      .send({ ...input, amount: 70 })
      .expect(201);
    await f.req
      .post(path)
      .send({ ...input, requestId: randomUUID(), amount: 1 })
      .expect(401);
  });

  it('结清后冲正仍锁金额，水电重算和读数补录不能改写已结清单', async () => {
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
      .expect(400);
    const utility = await db.getRepository(Bill).save({
      leaseId: f.id,
      ref: `UTILITY-${randomUUID()}`,
      source: BillSource.PERIODIC,
      name: '水费',
      category: BillCategory.UTILITY,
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

  it('卫生费逐项参与退租轧差，遗失钥匙押金不退，已部分退还的押金不重复退', async () => {
    const f = await fixture();
    await f.req
      .post(`${f.path}/keys`)
      .set(headers)
      .send({ quantity: 3, amount: 150, requestId: randomUUID() })
      .expect(201);
    await f.req
      .post(`${f.path}/keys/return`)
      .set(headers)
      .send({ quantity: 1, amount: 50, requestId: randomUUID() })
      .expect(201);
    const terminated = await f.req
      .post(`/api/v1/staff/leases/${f.id}/terminate`)
      .set(headers)
      .send({
        terminateDate: date,
        terminationReason: 'MUTUAL',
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
    expect(settlements.reduce((sum, bill) => sum + bill.totalAmount, 0)).toBe(
      -950,
    );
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

  it('临时收费产生独立账单，并拒绝空白名称', async () => {
    const f = await fixture();
    const result = await f.req
      .post(`${f.path}/incidental`)
      .set(headers)
      .send({
        requestId: randomUUID(),
        name: '上门服务费',
        amount: 35,
        date,
        note: '租客确认',
      })
      .expect(201);
    expect(result.body.data).toMatchObject({
      source: 'EXTRA',
      totalAmount: 35,
    });
    await f.req
      .post(`${f.path}/incidental`)
      .set(headers)
      .send({ requestId: randomUUID(), name: ' ', amount: 35, date })
      .expect(400);
  });
  it('周期末换房沿用网费，原房钥匙退款，新房钥匙另行办理', async () => {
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
    await f.req
      .post(`/api/v1/staff/bills/${netBill.id}/payments`)
      .set(headers)
      .send({
        requestId: randomUUID(),
        amount: netBill.totalAmount,
        method: 'CASH',
      })
      .expect(201);
    await f.req
      .post(`${f.path}/keys`)
      .set(headers)
      .send({ quantity: 2, amount: 100, requestId: randomUUID() })
      .expect(201);
    const old = await db
      .getRepository(Lease)
      .findOneOrFail({ where: { id: f.id }, relations: { room: true } });
    const room = await db
      .getRepository(Room)
      .findOneByOrFail({ apartmentId: old.room.apartmentId, roomNo: '102' });
    const result = await f.req
      .post(`/api/v1/staff/leases/${f.id}/transfer`)
      .set(headers)
      .send({
        targetRoomId: room.id,
        terminateDate: date,
        newEndDate: now.add(1, 'year').format('YYYY-MM-DD'),
        terminationReason: 'MUTUAL',
        returnedKeyCount: 2,
        keyRefundAmount: 100,
        finalWaterReading: 0,
        finalPowerReading: 0,
        refundMethod: 'CASH',
        rentCycle: 'MONTHLY',
        rentAmount: 1000,
        waterUnitPrice: 4,
        powerUnitPrice: 0.8,
        keyDepositAmount: 0,
      })
      .expect(201);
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
        nextMonth: 1,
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
    await db.transaction((manager) =>
      app
        .get(LeaseChargesService)
        .generate(newLease, manager, now.add(1, 'day').toDate()),
    );
    const nextBills = await db.getRepository(Bill).findBy({ leaseId: newId });
    expect(nextBills).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: '网费', totalAmount: 30 }),
        expect.objectContaining({
          category: BillCategory.RENT,
          totalAmount: 1000,
        }),
      ]),
    );
  });
  it('历史押金可直接登记退还，不强制补录单价和发放数量', async () => {
    const f = await fixture(undefined, 50);
    const before = await f.req.get(f.path).set(headers).expect(200);
    expect(before.body.data).toMatchObject({
      keyHolding: null,
      keyDepositBalance: 50,
    });
    await f.req
      .post(`${f.path}/keys/return`)
      .set(headers)
      .send({ quantity: 1, amount: 50, requestId: randomUUID() })
      .expect(201);
    const after = await f.req.get(f.path).set(headers).expect(200);
    expect(after.body.data.keyDepositBalance).toBe(0);
    expect(after.body.data.keyRecords).toEqual([
      expect.objectContaining({ action: 'RETURN', quantity: 1, amount: 50 }),
    ]);
  });

  it('房租已部分收款时补开网费单，不重新分配已经收取的押金', async () => {
    const f = await fixture(undefined, 0, 1050);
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
  it('撤销无现金收退的结算保留钥匙记录，并恢复数量与押金余额', async () => {
    const f = await fixture();
    await f.req
      .post(`${f.path}/keys`)
      .set(headers)
      .send({ requestId: randomUUID(), quantity: 1, amount: 50 })
      .expect(201);
    const result = await f.req
      .post(`/api/v1/staff/leases/${f.id}/terminate`)
      .set(headers)
      .send({
        terminateDate: date,
        terminationReason: 'MUTUAL',
        returnedKeyCount: 1,
        keyRefundAmount: 50,
        finalWaterReading: 0,
        finalPowerReading: 0,
        extraFees: [{ name: '清理费用', amount: 1050 }],
      })
      .expect(201);
    expect(result.body.data.settlementNetAmount).toBe(0);
    await f.req
      .post(`/api/v1/staff/checkouts/${result.body.data.checkoutId}/void`)
      .set(headers)
      .send({ reason: '重新核对' })
      .expect(201);
    const chargeSummary = await f.req.get(f.path).set(headers).expect(200);
    expect(chargeSummary.body.data).toMatchObject({
      keyHolding: 1,
      keyDepositBalance: 50,
    });
    expect(chargeSummary.body.data.keyRecords).toHaveLength(2);
    expect(chargeSummary.body.data.keyRecords).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: 'RETURN',
          quantity: 1,
          amount: 50,
          reversed: true,
        }),
      ]),
    );
  });

  it.each([0, 50])(
    '作废退租恢复原押金账单和台账（实收 %i 元）',
    async (paid) => {
      const f = await fixture(date, 0, 1000 + paid);
      const deposits = db.getRepository(Deposit);
      const bills = db.getRepository(Bill);
      const deposit = await deposits.findOneByOrFail({ leaseId: f.id });
      const bill = await bills.findOneByOrFail({ id: deposit.billId! });
      expect(bill.paidAmount).toBe(paid);
      const result = await f.req
        .post(`/api/v1/staff/leases/${f.id}/terminate`)
        .set(headers)
        .send({
          terminationReason: 'MUTUAL',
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
    },
  );

  it.each([true, false])(
    '跨账期退租先补服务费且重试不重复（分步 %s）',
    async (initiateOnly) => {
      const start = now.subtract(1, 'month').format('YYYY-MM-DD');
      const f = await fixture(start);
      // 上一租赁月已出账，本月任务尚未运行。
      await db.getRepository(LeaseCharge).save({
        leaseId: f.id,
        name: '周期网费',
        startDate: start,
        monthlyAmount: 30,
        nextMonth: 1,
      });
      const path = `/api/v1/staff/leases/${f.id}/terminate`;
      const input = {
        terminateDate: date,
        terminationReason: 'MUTUAL',
        refundMethod: 'CASH',
        initiateOnly,
      };
      const first = await f.req
        .post(path)
        .set(headers)
        .send(input)
        .expect(initiateOnly ? 201 : 400);
      const bill = await db
        .getRepository(Bill)
        .findOneByOrFail({ leaseId: f.id, name: '周期网费' });
      expect(bill.totalAmount).toBe(30);
      if (!initiateOnly) {
        expect(
          await db.getRepository(Checkout).countBy({ leaseId: f.id }),
        ).toBe(0);
        await f.req.post(path).set(headers).send(input).expect(400);
      }
      await f.req
        .post(`/api/v1/staff/bills/${bill.id}/payments`)
        .set(headers)
        .send({ requestId: randomUUID(), amount: 30, method: 'CASH' })
        .expect(201);
      await f.req
        .post(
          initiateOnly
            ? `/api/v1/staff/checkouts/${first.body.data.checkoutId}/settle`
            : path,
        )
        .set(headers)
        .send(input)
        .expect(201);
      expect(
        await db
          .getRepository(Bill)
          .countBy({ leaseId: f.id, name: '周期网费' }),
      ).toBe(1);
    },
  );

  it.each([true, false])(
    '强制清退等待实物或退款确认并恢复同一任务（持有钥匙 %s）',
    async (keys) => {
      const f = await fixture();
      if (keys)
        await f.req
          .post(`${f.path}/keys`)
          .set(headers)
          .send({ requestId: randomUUID(), quantity: 1, amount: 0 })
          .expect(201);
      const accepted = await f.req
        .post(`/api/v1/staff/master-leases/${f.masterLeaseId}/force-terminate`)
        .set(headers)
        .send({})
        .expect(202);
      const taskId = accepted.body.data.taskId as string;
      const tasks = app.get(MasterLeaseTerminationTaskService);
      /** 轮询持久化进度，同时立即报告意外的终态。 */
      async function waitForStep(currentStep: string) {
        for (let attempt = 0; attempt < 100; attempt++) {
          const task = await tasks.get(taskId);
          if (task.currentStep === currentStep) return task;
          if (task.status === MasterLeaseTerminationTaskStatus.FAILED)
            throw new Error(task.error ?? '清退失败');
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        throw new Error(`未进入 ${currentStep}`);
      }
      const waiting = await waitForStep('WAITING_FOR_SETTLEMENT');
      const checkoutId = waiting.steps.find(
        (step) => step.leaseId === f.id,
      )?.checkoutId;
      expect(checkoutId).toBeTruthy();
      expect(
        (await db.getRepository(Lease).findOneByOrFail({ id: f.id })).status,
      ).toBe('TERMINATING');
      await f.req
        .post(`/api/v1/staff/checkouts/${checkoutId}/settle`)
        .set(headers)
        .send({ refundMethod: 'CASH', returnedKeyCount: keys ? 1 : 0 })
        .expect(201);
      await app.get(MasterLeaseTerminationTaskRunner).resumeAfterSettlement();
      const done = await waitForStep('DONE');
      expect(done.steps.find((step) => step.leaseId === f.id)).toMatchObject({
        status: 'SUCCEEDED',
        checkoutId,
      });
      expect(await db.getRepository(Checkout).countBy({ leaseId: f.id })).toBe(
        1,
      );
    },
  );
  it('交割退出管理：在住租约及房态留档，租客和房东两侧停止出账', async () => {
    const f = await fixture(date, 0, 1050);
    const url = `/api/v1/staff/master-leases/${f.masterLeaseId}/handover`;
    const input = {
      recipient: '接手房东',
      note: '房租押金和预收款交由房东承接',
    };
    const before = await db.getRepository(Lease).findOneByOrFail({ id: f.id });
    const room = await db
      .getRepository(Room)
      .findOneByOrFail({ id: before.roomId });
    const archived = await f.req.post(url).set(headers).send(input).expect(201);
    expect(archived.body.data).toMatchObject({
      recipient: input.recipient,
      leases: [
        {
          roomNo: room.roomNo,
          leaseRef: before.ref,
          roomDeposit: 50,
          status: before.status,
        },
      ],
    });
    expect(archived.body.data.leases[0].bills.length).toBeGreaterThan(0);
    expect(
      await db.getRepository(Lease).findOneByOrFail({ id: f.id }),
    ).toMatchObject({
      status: 'HANDED_OVER',
      endDate: before.endDate,
      terminatedAt: null,
    });
    expect(
      (await db.getRepository(Room).findOneByOrFail({ id: room.id })).status,
    ).toBe(room.status);
    expect(await db.getRepository(Checkout).countBy({ leaseId: f.id })).toBe(0);
    expect(
      (await f.req.post(url).set(headers).send(input).expect(201)).body.data,
    ).toEqual(archived.body.data);
    const horizon = now.add(2, 'month').toDate();
    expect(
      (await app.get(BillingEngineService).billUpTo(f.id, { horizon })).billIds,
    ).toEqual([]);
    const expenses = db.getRepository(Expense);
    const expenseCount = await expenses.countBy({
      masterLeaseId: f.masterLeaseId,
    });
    expect(
      (
        await app
          .get(ExpenseEngineService)
          .billExpensesUpTo(f.masterLeaseId, { horizon })
      ).expenseIds,
    ).toEqual([]);
    expect(await expenses.countBy({ masterLeaseId: f.masterLeaseId })).toBe(
      expenseCount,
    );
    await f.req
      .post(`/api/v1/staff/leases/${f.id}/payments`)
      .set(headers)
      .send({ amount: 1, method: 'CASH', requestId: randomUUID() })
      .expect(400);
    await f.req
      .post('/api/v1/staff/expenses/manual')
      .set(headers)
      .send({
        apartmentId: room.apartmentId,
        expenseCategory: '清洁',
        amount: 30,
        occurredDate: date,
        paid: false,
      })
      .expect(400);
    await f.req
      .post(url)
      .set(headers)
      .send({ ...input, recipient: '另一位房东' })
      .expect(409);
    expect((await f.req.get(url).set(headers).expect(200)).body.data).toEqual(
      archived.body.data,
    );
  });
});
