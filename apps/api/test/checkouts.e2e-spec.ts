import { INestApplication } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import request from 'supertest';
import { BillingScheduleService } from '../src/modules/scheduling/billing-schedule.service';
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

    // 先付清押金账单，退租时押金可用额参与抵扣
    const bills = (
      await (
        await http()
          .get('/api/v1/staff/bills?pageSize=1000')
          .set(account.headers)
          .expect(200)
      ).body.data.items
    ).filter((b: any) => b.leaseId === leaseId);
    const depositBill = bills.find((b: any) =>
      b.items.every((i: any) => i.category === 'DEPOSIT'),
    );
    await http()
      .post(`/api/v1/staff/bills/${depositBill.id}/payments`)
      .set(account.headers)
      .send({ amount: 3000, method: 'BANK_TRANSFER' })
      .expect(201);

    const term = await http()
      .post(`/api/v1/staff/leases/${leaseId}/terminate`)
      .set(account.headers)
      .send({ terminateDate: today().format('YYYY-MM-DD') })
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

    // 详情：含结算单快照
    const detail = await http()
      .get(`/api/v1/staff/checkouts/${checkoutId}`)
      .set(account.headers)
      .expect(200);
    expect(detail.body.data.status).toBe('SETTLED');
    expect(detail.body.data.settlement.status).toBe('SETTLED');
    expect(detail.body.data.settlement.depositAppliedAmount).toBeGreaterThan(0);
  });

  it('作废重算：结算 VOID 留痕、租约/房间回退，可重新退租生成新结算单', async () => {
    const { leaseId, roomId } = await setupLease('302', 3000);

    const term = await http()
      .post(`/api/v1/staff/leases/${leaseId}/terminate`)
      .set(account.headers)
      .send({})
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
      .send({ damageDeduction: 100 })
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
      .query({ overdue: true })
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
    const scheduler = app.get(BillingScheduleService);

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
