import { INestApplication } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import request from 'supertest';
import {
  createTestApp,
  createUserAndOrg,
  deliverApartment,
  randomPhone,
  TestAccount,
} from './helpers';

dayjs.extend(utc);

const utcToday = () => dayjs.utc().format('YYYY-MM-DD');

/**
 * 出账游标（bills/expenses 引擎 billUpTo / billExpensesUpTo）e2e：
 * 游标主幂等（HTTP 重复触发收敛）、补跑封顶 12 期后续补、作废回滚重出。
 */
describe('Billing Cursor 出账游标 (e2e)', () => {
  let app: INestApplication;
  let account: TestAccount;
  const today = utcToday();
  const endDate = dayjs.utc(today).add(1, 'year').format('YYYY-MM-DD');
  /** 回溯 14 个月：序列出账日必然超过 12 个，补跑封顶可稳定触发 */
  const backdatedStart = dayjs
    .utc(today)
    .subtract(14, 'month')
    .format('YYYY-MM-DD');

  let leaseNowId: string;
  let leaseBackId: string;
  let masterLeaseId: string;

  const http = () => request(app.getHttpServer());

  /** 某租约的周期账单（剔除押金账单） */
  const periodicBills = async (leaseId: string) => {
    const res = await http()
      .get('/api/v1/staff/bills')
      .query({ pageSize: 1000 })
      .set(account.headers)
      .expect(200);
    return (res.body.data.items as any[]).filter(
      (b) =>
        b.leaseId === leaseId && b.source === 'PERIODIC' && b.status !== 'VOID',
    );
  };

  /** 某拿房合同的合同应付（剔除手工支出） */
  const contractExpenses = async (mlId: string) => {
    const res = await http()
      .get('/api/v1/staff/expenses')
      .query({ pageSize: 1000 })
      .set(account.headers)
      .expect(200);
    return (res.body.data.items as any[]).filter(
      (e) =>
        e.masterLeaseId === mlId &&
        e.source === 'CONTRACT' &&
        e.status !== 'VOID',
    );
  };

  const generateBills = (leaseId?: string) =>
    http()
      .post('/api/v1/staff/bills/generate')
      .set(account.headers)
      .send(leaseId ? { leaseId } : {})
      .expect(201);

  const generateExpenses = (masterLeaseId?: string) =>
    http()
      .post('/api/v1/staff/expenses/generate')
      .set(account.headers)
      .send(masterLeaseId ? { masterLeaseId } : {})
      .expect(201);

  const signLease = async (
    roomId: string,
    tenantName: string,
    startDate: string,
  ) => {
    const tenant = await http()
      .post('/api/v1/staff/tenants')
      .set(account.headers)
      .send({ name: tenantName, phone: randomPhone() })
      .expect(201);
    const res = await http()
      .post('/api/v1/staff/leases')
      .set(account.headers)
      .send({
        roomId,
        tenantId: tenant.body.data.id,
        startDate,
        endDate,
        rentCycle: 'MONTHLY',
        rentAmount: 2000,
        waterUnitPrice: 5,
        powerUnitPrice: 1,
        roomDepositAmount: 0,
        keyDepositAmount: 0,
        status: 'ACTIVE',
      })
      .expect(201);
    return res.body.data.id as string;
  };

  beforeAll(async () => {
    app = await createTestApp();
    account = await createUserAndOrg(app, '出账游标');

    const apt = await http()
      .post('/api/v1/staff/apartments')
      .set(account.headers)
      .send({
        name: `游标测试公寓-${Date.now()}`,
        address: '游标路 1 号',
      })
      .expect(201);
    const rooms = await http()
      .post(`/api/v1/staff/apartments/${apt.body.data.id}/rooms/batch`)
      .set(account.headers)
      .send({
        rooms: [
          { roomNo: '101', layout: '单间' },
          { roomNo: '102', layout: '单间' },
        ],
      })
      .expect(201);
    const [room101, room102] = rooms.body.data;
    await deliverApartment(app, account.headers, apt.body.data.id);

    leaseNowId = await signLease(room101.id, '游标甲', today);
    leaseBackId = await signLease(room102.id, '游标乙', backdatedStart);

    // 拿房合同（应付侧）：独立公寓（同公寓仅允许一份生效拿房合同），回溯起租
    const mlApt = await http()
      .post('/api/v1/staff/apartments')
      .set(account.headers)
      .send({
        name: `游标应付公寓-${Date.now()}`,
        address: '游标路 2 号',
      })
      .expect(201);
    const landlord = await http()
      .post('/api/v1/staff/landlords')
      .set(account.headers)
      .send({ name: '游标房东', phone: randomPhone() })
      .expect(201);
    const ml = await http()
      .post('/api/v1/staff/master-leases')
      .set(account.headers)
      .send({
        apartmentId: mlApt.body.data.id,
        landlordId: landlord.body.data.id,
        startDate: backdatedStart,
        endDate,
        rentCycle: 'MONTHLY',
        rentAmount: 3000,
        depositAmount: 0,
        waterUnitPrice: 4,
        powerUnitPrice: 0.8,
        isDelivered: true,
        status: 'ACTIVE',
      })
      .expect(201);
    masterLeaseId = ml.body.data.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('当期租约：签约出首期，重复 generate 幂等收敛，作废后重出且仅一张', async () => {
    const initial = await periodicBills(leaseNowId);
    expect(initial).toHaveLength(1);

    await generateBills(leaseNowId);
    await generateBills(leaseNowId);
    expect(await periodicBills(leaseNowId)).toHaveLength(1);

    // 作废周期账单 → 游标回滚 → generate 重出该出账日
    await http()
      .post(`/api/v1/staff/bills/${initial[0].id}/void`)
      .set(account.headers)
      .expect(201);
    expect(await periodicBills(leaseNowId)).toHaveLength(0);

    await generateBills(leaseNowId);
    const reissued = await periodicBills(leaseNowId);
    expect(reissued).toHaveLength(1);
    expect(reissued[0].billingDate).toBe(initial[0].billingDate);
    expect(reissued[0].id).not.toBe(initial[0].id);

    await generateBills(leaseNowId);
    expect(await periodicBills(leaseNowId)).toHaveLength(1);
  });

  it('回溯租约：签约一次最多补 12 期，generate 分次补齐后收敛', async () => {
    // 签约事务内的 billUpTo 受封顶 12 期限制
    const afterSign = await periodicBills(leaseBackId);
    expect(afterSign).toHaveLength(12);

    // 继续 generate 补齐剩余出账日（14 个月回溯 → 序列日 > 12）
    await generateBills(leaseBackId);
    const caughtUp = await periodicBills(leaseBackId);
    expect(caughtUp.length).toBeGreaterThan(12);

    // 收敛：再次 generate 不再新增
    await generateBills(leaseBackId);
    expect(await periodicBills(leaseBackId)).toHaveLength(caughtUp.length);
  });

  it('合同应付：签约封顶 12 期，generate 补齐收敛；作废回滚重出', async () => {
    const afterSign = await contractExpenses(masterLeaseId);
    // 12 个出账日：首期仅租金 → 12 张租金 + 11 张水电 = 23 张
    expect(afterSign).toHaveLength(23);

    await generateExpenses(masterLeaseId);
    const caughtUp = await contractExpenses(masterLeaseId);
    expect(caughtUp.length).toBeGreaterThan(12);

    await generateExpenses(masterLeaseId);
    expect(await contractExpenses(masterLeaseId)).toHaveLength(caughtUp.length);

    // 作废最早一期合同应付 → 游标回滚 → generate 重出
    const earliest = caughtUp.reduce((a, b) =>
      a.billingDate < b.billingDate ? a : b,
    );
    await http()
      .post(`/api/v1/staff/expenses/${earliest.id}/void`)
      .set(account.headers)
      .expect(201);
    await generateExpenses(masterLeaseId);
    const reissued = await contractExpenses(masterLeaseId);
    expect(reissued).toHaveLength(caughtUp.length);
    expect(
      reissued.filter((e) => e.billingDate === earliest.billingDate),
    ).toHaveLength(1);

    await generateExpenses(masterLeaseId);
    expect(await contractExpenses(masterLeaseId)).toHaveLength(caughtUp.length);
  });
});
