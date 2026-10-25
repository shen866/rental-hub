import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Bill, BillSource } from '../src/modules/bills/entities/bill.entity';
import { Deposit } from '../src/modules/leases/entities/deposit.entity';
import {
  createTestApp,
  createUserAndOrg,
  deliverApartment,
  randomPhone,
  TestAccount,
} from './helpers';

dayjs.extend(utc);

describe('退租轧差结算闭环（e2e）', () => {
  let app: INestApplication;
  let account: TestAccount;
  const start = dayjs.utc().startOf('day').format('YYYY-MM-DD');
  const end = dayjs.utc().startOf('day').add(9, 'day').format('YYYY-MM-DD');
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    account = await createUserAndOrg(app, '轧差结算测试');
  });
  afterAll(async () => {
    await app.close();
  });

  /** 创建十天租约；roomDeposit 为 0 时不产生押金账单，隔离租金应收与实收。 */
  async function setup(paid: number, roomDeposit = 0) {
    const apartment = await http()
      .post('/api/v1/staff/apartments')
      .set(account.headers)
      .send({ name: `轧差测试${randomPhone()}`, address: '测试路' })
      .expect(201);
    const apartmentId = apartment.body.data.id as string;
    await deliverApartment(app, account.headers, apartmentId);
    const rooms = await http()
      .post(`/api/v1/staff/apartments/${apartmentId}/rooms/batch`)
      .set(account.headers)
      .send({ rooms: [{ roomNo: '101', layout: '一室' }] })
      .expect(201);
    const tenant = await http()
      .post('/api/v1/staff/tenants')
      .set(account.headers)
      .send({ name: '计费租客', phone: randomPhone() })
      .expect(201);
    const response = await http()
      .post('/api/v1/staff/leases')
      .set(account.headers)
      .send({
        roomId: rooms.body.data[0].id,
        tenantId: tenant.body.data.id,
        startDate: start,
        endDate: dayjs.utc().add(1, 'year').format('YYYY-MM-DD'),
        rentCycle: 'MONTHLY',
        rentAmount: 3000,
        waterUnitPrice: 5,
        powerUnitPrice: 1,
        roomDepositAmount: roomDeposit,
        keyDepositAmount: 0,
        initialWaterReading: 0,
        initialPowerReading: 0,
        status: 'ACTIVE',
      })
      .expect(201);
    const leaseId = response.body.data.id as string;
    const bill = await app
      .get(DataSource)
      .getRepository(Bill)
      .findOneOrFail({
        where: { leaseId, source: BillSource.PERIODIC },
        relations: { items: true },
      });
    if (paid > 0)
      await http()
        .post(`/api/v1/staff/bills/${bill.id}/payments`)
        .set(account.headers)
        .send({ requestId: randomUUID(), amount: paid, method: 'CASH' })
        .expect(201);
    return { leaseId, bill };
  }

  async function getBill(billId: string) {
    const res = await http()
      .get(`/api/v1/staff/bills/${billId}`)
      .set(account.headers)
      .expect(200);
    return res.body.data;
  }

  async function terminate(leaseId: string, data = {}) {
    return http()
      .post(`/api/v1/staff/leases/${leaseId}/terminate`)
      .set(account.headers)
      .send({
        terminationReason: 'MUTUAL',
        terminateDate: end,
        finalWaterReading: 0,
        finalPowerReading: 0,
        ...data,
      });
  }

  it.each([0, 1000, 3000])(
    '月付已收 %s：原账单不动按原额收取，欠款保留可继续收取',
    async (paid) => {
      const { leaseId, bill } = await setup(paid);
      const result = await terminate(leaseId);
      expect(result.status).toBe(201);
      expect(result.body.data.rentAdjustmentAmount).toBe(0);
      expect(result.body.data.settlementNetAmount).toBe(0);
      expect(result.body.data.unpaidPeriodicAmount).toBe(3000 - paid);
      expect(result.body.data.outstandingAmount).toBe(3000 - paid);
      // 原周期账单完全不动
      const original = await getBill(bill.id);
      expect(original.totalAmount).toBe(3000);
      expect(original.items).toHaveLength(1);
      // 结算账单（仅尾期水电读数 0）不含租金条目
      const settlement = await getBill(result.body.data.settlementBillId);
      expect(settlement.source).toBe('SETTLEMENT');
      expect(
        settlement.items.some(
          (item: { category: string }) => item.category === 'RENT',
        ),
      ).toBe(false);
      // 原账单欠款走正常收款流程
      if (paid < 3000)
        await http()
          .post(`/api/v1/staff/bills/${bill.id}/payments`)
          .set(account.headers)
          .send({
            requestId: randomUUID(),
            amount: 3000 - paid,
            method: 'CASH',
          })
          .expect(201);
      // 重复退租拒绝
      await terminate(leaseId).then((duplicate) =>
        expect(duplicate.status).toBe(400),
      );
    },
  );

  it.each([0, 1000, 3000])(
    '日租120元，已收 %s：原账单不动，多退 1800 进结算账单并登记退付',
    async (paid) => {
      const { leaseId, bill } = await setup(paid);
      const result = await terminate(leaseId, {
        rentSettlementMode: 'DAILY',
        dailyRent: 120,
        dailyRentStartDate: start,
      });
      expect(result.status).toBe(201);
      expect(result.body.data.rentAdjustmentAmount).toBe(-1800);
      expect(result.body.data.dailyRentDays).toBe(10);
      expect(result.body.data.settlementNetAmount).toBe(-1800);
      expect(result.body.data.unpaidPeriodicAmount).toBe(3000 - paid);
      // 原周期账单完全不动（总额与条目）
      const original = await getBill(bill.id);
      expect(original.totalAmount).toBe(3000);
      expect(original.items).toHaveLength(1);
      // 结算账单含租金调整负项，净额 -1800 待退付
      const settlementBillId = result.body.data.settlementBillId as string;
      const settlement = await getBill(settlementBillId);
      const rentItem = settlement.items.find(
        (item: { category: string }) => item.category === 'RENT',
      );
      expect(rentItem.amount).toBe(-1800);
      expect(settlement.totalAmount).toBe(-1800);
      expect(settlement.status).toBe('UNPAID');
      // 结算账单不能收款（退付单）
      await http()
        .post(`/api/v1/staff/bills/${settlementBillId}/payments`)
        .set(account.headers)
        .send({ requestId: randomUUID(), amount: 1, method: 'CASH' })
        .expect(400);
      // 登记退付：满额后结清，重复退付拒绝
      await http()
        .post(`/api/v1/staff/bills/${settlementBillId}/refunds`)
        .set(account.headers)
        .send({ requestId: randomUUID(), amount: 1800, method: 'CASH' })
        .expect(201);
      await http()
        .post(`/api/v1/staff/bills/${settlementBillId}/refunds`)
        .set(account.headers)
        .send({ requestId: randomUUID(), amount: 1, method: 'CASH' })
        .expect(400);
      const refunded = await getBill(settlementBillId);
      expect(refunded.paidAmount).toBe(-1800);
      expect(refunded.status).toBe('PAID');
      expect(
        refunded.payments.some(
          (payment: { amount: number }) => payment.amount === -1800,
        ),
      ).toBe(true);
      // 原账单欠款不受影响，继续收取
      if (paid < 3000)
        await http()
          .post(`/api/v1/staff/bills/${bill.id}/payments`)
          .set(account.headers)
          .send({
            requestId: randomUUID(),
            amount: 3000 - paid,
            method: 'CASH',
          })
          .expect(201);
    },
  );

  it('日租净额为正且已补收后，拒绝作废退租', async () => {
    const { leaseId, bill } = await setup(3000);
    const result = await terminate(leaseId, {
      rentSettlementMode: 'DAILY',
      dailyRent: 350,
      dailyRentStartDate: start,
    });
    expect(result.status).toBe(201);
    expect(result.body.data.rentAdjustmentAmount).toBe(500);
    expect(result.body.data.settlementNetAmount).toBe(500);
    expect(result.body.data.outstandingAmount).toBe(500);
    const settlementBillId = result.body.data.settlementBillId as string;
    // 正净额走正常收款
    await http()
      .post(`/api/v1/staff/bills/${settlementBillId}/payments`)
      .set(account.headers)
      .send({ requestId: randomUUID(), amount: 500, method: 'CASH' })
      .expect(201);
    expect((await getBill(settlementBillId)).status).toBe('PAID');
    await http()
      .post(`/api/v1/staff/checkouts/${result.body.data.checkoutId}/void`)
      .set(account.headers)
      .send({ reason: '改为月付' })
      .expect(400);
    expect(await getBill(settlementBillId)).toMatchObject({
      status: 'PAID',
      totalAmount: 500,
      paidAmount: 500,
    });
    expect((await getBill(bill.id)).totalAmount).toBe(3000);
  });

  it('押金 1000 + 定损 100 + 水电 100：结算账单轧差净退 800，押金台账全额退付', async () => {
    const { leaseId, bill } = await setup(0, 1000);
    // 统一账单口径：押金并入首期周期账单（房租 3000 + 押金 1000），全额收清押金才可退
    await http()
      .post(`/api/v1/staff/bills/${bill.id}/payments`)
      .set(account.headers)
      .send({ requestId: randomUUID(), amount: 4000, method: 'BANK_TRANSFER' })
      .expect(201);

    const result = await terminate(leaseId, {
      damageDeduction: 100,
      finalWaterReading: 20,
    });
    expect(result.status).toBe(201);
    // -1000 应退押金 + 100 水费（20 吨 × 5）+ 0 电费 + 100 定损 = -800
    expect(result.body.data.settlementNetAmount).toBe(-800);
    expect(result.body.data.depositReturnedAmount).toBe(1000);
    const settlement = await getBill(result.body.data.settlementBillId);
    expect(
      settlement.items.map((item: { name: string; amount: number }) => [
        item.name,
        item.amount,
      ]),
    ).toEqual([
      ['水费（尾期实算）', 100],
      ['电费（尾期实算）', 0],
      ['应退押金（房租押金）', -1000],
      ['损坏扣款（验收定损）', 100],
    ]);
    // 押金台账：全额 REFUND、无抵扣
    const deposit = await app
      .get(DataSource)
      .getRepository(Deposit)
      .findOneOrFail({ where: { leaseId } });
    expect(deposit.refundedAmount).toBe(1000);
    expect(deposit.deductedAmount).toBe(0);
    expect(deposit.status).toBe('REFUNDED');
    // 登记退付 800 后结算账单结清
    await http()
      .post(`/api/v1/staff/bills/${settlement.id}/refunds`)
      .set(account.headers)
      .send({ requestId: randomUUID(), amount: 800, method: 'BANK_TRANSFER' })
      .expect(201);
    expect((await getBill(settlement.id)).status).toBe('PAID');
  });

  it('日租缺省转换日时按最后一个完整租赁月起始日结算', async () => {
    const { leaseId } = await setup(3000);

    const result = await terminate(leaseId, {
      rentSettlementMode: 'DAILY',
      dailyRent: 120,
    });

    expect(result.status).toBe(201);
    expect(result.body.data.rentAdjustmentAmount).toBe(-1800);
    expect(result.body.data.dailyRentDays).toBe(10);
    expect(
      dayjs.utc(result.body.data.dailyRentStartDate).format('YYYY-MM-DD'),
    ).toBe(start);
  });

  it('缺日租价、非租赁月边界或早于起租日均拒绝，且不产生结算账单', async () => {
    const { leaseId, bill } = await setup(3000);
    for (const data of [
      { rentSettlementMode: 'DAILY', dailyRentStartDate: start },
      {
        rentSettlementMode: 'DAILY',
        dailyRent: 120,
        dailyRentStartDate: dayjs.utc(start).add(1, 'day').format('YYYY-MM-DD'),
      },
      {
        terminateDate: dayjs.utc(start).subtract(1, 'day').format('YYYY-MM-DD'),
      },
    ])
      expect((await terminate(leaseId, data)).status).toBe(400);
    const bills = await app
      .get(DataSource)
      .getRepository(Bill)
      .find({ where: { leaseId, source: BillSource.SETTLEMENT } });
    expect(bills).toHaveLength(0);
    expect((await getBill(bill.id)).totalAmount).toBe(3000);
  });
});
