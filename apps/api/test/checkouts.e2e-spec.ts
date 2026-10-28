import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Deposit } from '../src/modules/leases/entities/deposit.entity';
import { BillingDueJob } from '../src/modules/bills/services/billing-due.job';
import {
  createTestApp,
  createUserAndOrg,
  deliverApartment,
  randomPhone,
} from './helpers';

dayjs.extend(utc);

const today = () => dayjs.utc().startOf('day');

describe('退房验收单与逾期汇总（B-3/B-4/B-7/B-8/B-10，e2e）', () => {
  let app: INestApplication;
  let account: ReturnType<typeof createUserAndOrg> extends Promise<infer T>
    ? T
    : never;

  beforeAll(async () => {
    app = await createTestApp();
    account = await createUserAndOrg(app, '退房验收测试');
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  const setupLease = async (
    roomNo: string,
    deposit: number,
    startMonthsAgo = 0,
  ) => {
    const start = today().subtract(startMonthsAgo, 'month');
    const aptRes = await http()
      .post('/api/v1/staff/apartments')
      .set(account.headers)
      .send({
        name: `验收公寓-${roomNo}-${Date.now()}`,
        address: '验收路 1 号',
      })
      .expect(201);
    const roomRes = await http()
      .post(`/api/v1/staff/apartments/${aptRes.body.data.id}/rooms/batch`)
      .set(account.headers)
      .send({ rooms: [{ roomNo, layout: '一室一厅' }] })
      .expect(201);
    // 公寓须先完成拿房交付（DELIVERED）才可签约
    await deliverApartment(app, account.headers, aptRes.body.data.id);
    const tenantRes = await http()
      .post('/api/v1/staff/tenants')
      .set(account.headers)
      .send({ name: `租客-${roomNo}`, phone: randomPhone() })
      .expect(201);
    const leaseRes = await http()
      .post('/api/v1/staff/leases')
      .set(account.headers)
      .send({
        roomId: roomRes.body.data[0].id,
        tenantId: tenantRes.body.data.id,
        startDate: start.format('YYYY-MM-DD'),
        endDate: start.add(1, 'year').format('YYYY-MM-DD'),
        rentCycle: 'MONTHLY',
        rentAmount: 2000,
        waterUnitPrice: 5,
        powerUnitPrice: 1,
        roomDepositAmount: deposit,
        keyDepositAmount: 0,
        initialWaterReading: 0,
        initialPowerReading: 0,
        status: 'ACTIVE',
      })
      .expect(201);
    return {
      leaseId: leaseRes.body.data.id as string,
      roomId: roomRes.body.data[0].id as string,
    };
  };

  it('退租生成验收单：/checkouts 列表与详情可见结算快照，isEarly 判定生效', async () => {
    const { leaseId } = await setupLease('301', 3000);

    // 首期周期账单 = 房租 2000 + 押金 3000，全额收清后押金可退
    const bills = (
      await (
        await http()
          .get('/api/v1/staff/bills?pageSize=1000')
          .set(account.headers)
          .expect(200)
      ).body.data.items
    ).filter((b: any) => b.leaseId === leaseId);
    const firstBill = bills.find((b: any) => b.source === 'PERIODIC');
    await http()
      .post(`/api/v1/staff/bills/${firstBill.id}/payments`)
      .set(account.headers)
      .send({ requestId: randomUUID(), amount: 5000, method: 'BANK_TRANSFER' })
      .expect(201);

    const term = await http()
      .post(`/api/v1/staff/leases/${leaseId}/terminate`)
      .set(account.headers)
      .send({
        terminationReason: 'MUTUAL',
        terminateDate: today().format('YYYY-MM-DD'),
      })
      .expect(201);
    const checkoutId = term.body.data.checkoutId as string;
    // 退租日早于租约结束日 → 提前退租
    expect(term.body.data.isEarly).toBe(true);

    // 列表：按状态筛选可见
    const list = await http()
      .get('/api/v1/staff/checkouts')
      .query({ status: 'SETTLED' })
      .set(account.headers)
      .expect(200);
    const item = list.body.data.items.find((c: any) => c.id === checkoutId);
    expect(item).toBeDefined();
    expect(item.leaseId).toBe(leaseId);

    // 详情：含结算单快照（押金全额退付 3000，无抵扣）
    const detail = await http()
      .get(`/api/v1/staff/checkouts/${checkoutId}`)
      .set(account.headers)
      .expect(200);
    expect(detail.body.data.status).toBe('SETTLED');
    expect(detail.body.data.settlement.status).toBe('SETTLED');
    expect(detail.body.data.settlement.depositReturnedAmount).toBe(3000);
    expect(detail.body.data.settlement.depositAppliedAmount).toBe(0);
    expect(detail.body.data.settlement.settlementNetAmount).toBe(-3000);
  });

  it.each([
    ['TENANT', 3000, 0, 3000, 0],
    ['TENANT', 3000, 0, 1000, 2000],
    ['TENANT', 3000, 0, 0, 3000],
    ['LANDLORD', 0, 3000, 3000, -6000],
    ['MUTUAL', 0, 0, 3000, -3000],
  ])(
    '提前退租 %s：违约金/赔偿条目、押金全额退付与轧差净额一致',
    async (
      terminationReason,
      penalty,
      compensation,
      depositPaid,
      expectedNet,
    ) => {
      const { leaseId } = await setupLease(
        `liability-${terminationReason}`,
        3000,
      );
      const bills = (
        await http()
          .get('/api/v1/staff/bills?pageSize=1000')
          .set(account.headers)
          .expect(200)
      ).body.data.items.filter((bill: any) => bill.leaseId === leaseId);
      // 首期合并账单（房租 2000 + 押金 3000）：实收先覆盖房租，余额计押金；
      // 支付 2000 + depositPaid 可使押金实收恰为 depositPaid
      const firstBill = bills.find((bill: any) => bill.source === 'PERIODIC');
      const payAmount = 2000 + depositPaid;
      await http()
        .post(`/api/v1/staff/bills/${firstBill.id}/payments`)
        .set(account.headers)
        .send({
          requestId: randomUUID(),
          amount: payAmount,
          method: 'BANK_TRANSFER',
        })
        .expect(201);
      // 发起方式缺失/非法均不能产生清算流水或终止租约。
      await http()
        .post(`/api/v1/staff/leases/${leaseId}/terminate`)
        .set(account.headers)
        .send({ terminateDate: today().format('YYYY-MM-DD') })
        .expect(400);
      await http()
        .post(`/api/v1/staff/leases/${leaseId}/terminate`)
        .set(account.headers)
        .send({ terminationReason: 'UNKNOWN' })
        .expect(400);
      const term = (
        await http()
          .post(`/api/v1/staff/leases/${leaseId}/terminate`)
          .set(account.headers)
          .send({
            terminationReason,
            terminateDate: today().format('YYYY-MM-DD'),
          })
          .expect(201)
      ).body.data;
      expect(term).toMatchObject({
        isEarly: true,
        terminationReason,
        tenantPenaltyAmount: penalty,
        landlordCompensationAmount: compensation,
        settlementNetAmount: expectedNet,
        depositReturnedAmount: depositPaid,
      });
      // 结算账单：违约金/赔偿/应退押金各自独立列项，总额为轧差净额
      const settlementBill = (
        await http()
          .get(`/api/v1/staff/bills/${term.settlementBillId}`)
          .set(account.headers)
          .expect(200)
      ).body.data;
      expect(
        settlementBill.items
          .filter((item: any) => item.name.includes('违约金'))
          .map((item: any) => item.amount),
      ).toEqual(penalty ? [penalty] : []);
      expect(
        settlementBill.items
          .filter((item: any) => item.name.includes('赔偿'))
          .map((item: any) => item.amount),
      ).toEqual(compensation ? [-compensation] : []);
      expect(
        settlementBill.items
          .filter((item: any) => item.category === 'DEPOSIT')
          .map((item: any) => item.amount),
      ).toEqual(depositPaid > 0 ? [-depositPaid] : []);
      expect(settlementBill.totalAmount).toBe(expectedNet);
      // 押金台账：全额 REFUND、无抵扣流水
      if (depositPaid > 0) {
        const deposit = await app
          .get(DataSource)
          .getRepository(Deposit)
          .findOneOrFail({ where: { leaseId } });
        expect(deposit.refundedAmount).toBe(depositPaid);
        expect(deposit.deductedAmount).toBe(0);
        expect(deposit.status).toBe('REFUNDED');
      }
      const detail = (
        await http()
          .get(`/api/v1/staff/checkouts/${term.checkoutId}`)
          .set(account.headers)
          .expect(200)
      ).body.data;
      expect(detail.settlement).toMatchObject({
        terminationReason,
        tenantPenaltyAmount: penalty,
        landlordCompensationAmount: compensation,
        settlementNetAmount: expectedNet,
        depositReturnedAmount: depositPaid,
        outstandingAmount: Math.max(0, expectedNet),
      });
    },
  );

  it('作废重算：结算 VOID 留痕、租约/房间回退，可重新退租生成新结算单', async () => {
    const { leaseId, roomId } = await setupLease('302', 3000);

    const term = await http()
      .post(`/api/v1/staff/leases/${leaseId}/terminate`)
      .set(account.headers)
      .send({ terminationReason: 'MUTUAL' })
      .expect(201);
    const checkoutId = term.body.data.checkoutId as string;

    // 作废：必须填写原因
    await http()
      .post(`/api/v1/staff/checkouts/${checkoutId}/void`)
      .set(account.headers)
      .send({})
      .expect(400);

    const voided = await http()
      .post(`/api/v1/staff/checkouts/${checkoutId}/void`)
      .set(account.headers)
      .send({ reason: '定损金额录入错误' })
      .expect(201);
    expect(voided.body.data.status).toBe('VOID');
    expect(voided.body.data.settlement.status).toBe('VOID');
    expect(voided.body.data.settlement.voidReason).toBe('定损金额录入错误');

    // 租约回退生效、房间回退占用
    const lease = await http()
      .get(`/api/v1/staff/leases/${leaseId}`)
      .set(account.headers)
      .expect(200);
    expect(lease.body.data.status).toBe('ACTIVE');
    expect(lease.body.data.terminatedAt).toBeNull();
    const room = await http()
      .get(`/api/v1/staff/rooms/${roomId}`)
      .set(account.headers)
      .expect(200);
    expect(room.body.data.status).toBe('OCCUPIED');

    // 原验收单不可重复作废
    await http()
      .post(`/api/v1/staff/checkouts/${checkoutId}/void`)
      .set(account.headers)
      .send({ reason: '再次作废' })
      .expect(400);

    // 重新退租生成新结算单
    const again = await http()
      .post(`/api/v1/staff/leases/${leaseId}/terminate`)
      .set(account.headers)
      .send({ terminationReason: 'MUTUAL', damageDeduction: 100 })
      .expect(201);
    expect(again.body.data.checkoutId).not.toBe(checkoutId);

    // 列表中旧单 VOID、新单 SETTLED
    const list = await http()
      .get('/api/v1/staff/checkouts')
      .set(account.headers)
      .expect(200);
    const mine = list.body.data.items.filter((c: any) => c.leaseId === leaseId);
    expect(mine.map((c: any) => c.status).sort()).toEqual(['SETTLED', 'VOID']);
  });

  it('结算作废不覆盖房间上已经发生的维护状态', async () => {
    const { leaseId, roomId } = await setupLease('304', 0);

    const term = await http()
      .post(`/api/v1/staff/leases/${leaseId}/terminate`)
      .set(account.headers)
      .send({ terminationReason: 'MUTUAL' })
      .expect(201);
    const checkoutId = term.body.data.checkoutId as string;

    // 结算完成后房间空置；人工改为维护中，模拟结算后发生的新状态
    await http()
      .patch(`/api/v1/staff/rooms/${roomId}`)
      .set(account.headers)
      .send({ status: 'MAINTENANCE' })
      .expect(200);

    await http()
      .post(`/api/v1/staff/checkouts/${checkoutId}/void`)
      .set(account.headers)
      .send({ reason: '重算' })
      .expect(201);

    // 租约回退生效，但房间只从 VACANT 恢复，维护状态不被覆盖
    const lease = await http()
      .get(`/api/v1/staff/leases/${leaseId}`)
      .set(account.headers)
      .expect(200);
    expect(lease.body.data.status).toBe('ACTIVE');
    const room = await http()
      .get(`/api/v1/staff/rooms/${roomId}`)
      .set(account.headers)
      .expect(200);
    expect(room.body.data.status).toBe('MAINTENANCE');
  });

  it('逾期派生与汇总：过期未结账单标记 isOverdue 并计入 overdue-summary', async () => {
    // 一个月前起租（签约只出最近一期），手动 generate 补齐上月账单
    const { leaseId } = await setupLease('303', 0, 1);
    await http()
      .post('/api/v1/staff/bills/generate')
      .set(account.headers)
      .send({ leaseId })
      .expect(201);

    // 逾期筛选返回该账单且 isOverdue=true
    const overdue = await http()
      .get('/api/v1/staff/bills')
      .query({ overdue: true, pageSize: 1000 })
      .set(account.headers)
      .expect(200);
    const overdueBill = overdue.body.data.items.find(
      (b: any) => b.leaseId === leaseId,
    );
    expect(overdueBill).toBeDefined();
    expect(overdueBill.isOverdue).toBe(true);

    // 汇总：单数与金额（该账单全额未收）
    const summary = await http()
      .get('/api/v1/staff/bills/overdue-summary')
      .set(account.headers)
      .expect(200);
    expect(summary.body.data.totalCount).toBeGreaterThanOrEqual(1);
    expect(summary.body.data.totalAmount).toBeGreaterThanOrEqual(2000);
    expect(summary.body.data.byTenant.length).toBeGreaterThanOrEqual(1);
    expect(summary.body.data.byApartment.length).toBeGreaterThanOrEqual(1);
  });

  it('月度自动出账幂等：重复触发不重复出账（B-10）', async () => {
    const { leaseId } = await setupLease('304', 0);
    const scheduler = app.get(BillingDueJob);

    await scheduler.generateDaily();
    const billsAfterFirst = (
      await (
        await http()
          .get('/api/v1/staff/bills?pageSize=1000')
          .set(account.headers)
          .expect(200)
      ).body.data.items.filter((b: any) => b.leaseId === leaseId)
    ).length;

    await scheduler.generateDaily();
    const billsAfterSecond = (
      await (
        await http()
          .get('/api/v1/staff/bills?pageSize=1000')
          .set(account.headers)
          .expect(200)
      ).body.data.items.filter((b: any) => b.leaseId === leaseId)
    ).length;

    expect(billsAfterFirst).toBeGreaterThan(0);
    expect(billsAfterSecond).toBe(billsAfterFirst);
  });
});
