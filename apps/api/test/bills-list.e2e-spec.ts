import { randomUUID } from 'node:crypto';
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

/**
 * 账单列表服务端分页与筛选（e2e）：
 * 覆盖 page/pageSize、keyword（房间号/租客姓名）、apartmentId、leaseId、
 * unsettled、status-counts 分段计数与 lease-groups 按房间分组。
 * e2e 共享同一测试库，房间号/租客名带唯一后缀避免与其它用例互相匹配。
 */
describe('Bills 列表分页与筛选 (e2e)', () => {
  let app: INestApplication;
  let account: TestAccount;
  const uniq = Date.now().toString(36);
  // 旧租约：起租 45 天前 → 签约补出账直接产出首期（UNPAID，已逾期）与第二期（PENDING 待抄表，也逾期）
  let oldLeaseId: string;
  // 新租约：起租 1 个月前 → 签约产出首期（已逾期）与第二期（今天出账当天截止，不逾期）；首期全额收款变已结清
  let newLeaseId: string;
  let newApartmentId: string;
  const oldRoomNo = `筛${uniq}甲`;
  const newRoomNo = `筛${uniq}乙`;
  const oldTenantName = `房客${uniq}甲`;
  const newTenantName = `房客${uniq}乙`;

  const http = () => request(app.getHttpServer());
  const listBills = (query: Record<string, unknown>) =>
    http()
      .get('/api/v1/staff/bills')
      .query(query)
      .set(account.headers)
      .expect(200)
      .then((res) => res.body.data as { items: any[]; total: number });

  beforeAll(async () => {
    app = await createTestApp();
    account = await createUserAndOrg(app, '账单筛选');

    const createApartmentWithRoom = async (name: string, roomNo: string) => {
      const apt = await http()
        .post('/api/v1/staff/apartments')
        .set(account.headers)
        .send({ name, address: '筛选路 1 号' })
        .expect(201);
      const rooms = await http()
        .post(`/api/v1/staff/apartments/${apt.body.data.id}/rooms/batch`)
        .set(account.headers)
        .send({ rooms: [{ roomNo, layout: '单间' }] })
        .expect(201);
      await deliverApartment(app, account.headers, apt.body.data.id);
      return { apartmentId: apt.body.data.id, roomId: rooms.body.data[0].id };
    };
    const createTenant = async (name: string) => {
      const tenant = await http()
        .post('/api/v1/staff/tenants')
        .set(account.headers)
        .send({ name, phone: randomPhone() })
        .expect(201);
      return tenant.body.data.id as string;
    };
    const createLease = async (
      roomId: string,
      tenantId: string,
      startDate: string,
      rentAmount: number,
    ) => {
      const lease = await http()
        .post('/api/v1/staff/leases')
        .set(account.headers)
        .send({
          roomId,
          tenantId,
          startDate,
          endDate: dayjs.utc(startDate).add(1, 'year').format('YYYY-MM-DD'),
          rentCycle: 'MONTHLY',
          rentAmount,
          waterUnitPrice: 5,
          powerUnitPrice: 1,
          roomDepositAmount: 0,
          keyDepositAmount: 0,
          status: 'ACTIVE',
        })
        .expect(201);
      return lease.body.data.id as string;
    };

    const oldApt = await createApartmentWithRoom(
      `筛选公寓${uniq}甲`,
      oldRoomNo,
    );
    const newApt = await createApartmentWithRoom(
      `筛选公寓${uniq}乙`,
      newRoomNo,
    );
    newApartmentId = newApt.apartmentId;

    oldLeaseId = await createLease(
      oldApt.roomId,
      await createTenant(oldTenantName),
      dayjs.utc().subtract(45, 'day').format('YYYY-MM-DD'),
      1500,
    );
    // 起租 45 天前：签约补出账已生成两期（首期 UNPAID + 第二期 PENDING 待抄表，截止日 14 天前，均逾期）；
    // 手动 generate 无伪上界可传，对已追平游标幂等空转
    const gen = await http()
      .post('/api/v1/staff/bills/generate')
      .set(account.headers)
      .send({ leaseId: oldLeaseId })
      .expect(201);
    expect(gen.body.data.billIds).toHaveLength(0);

    newLeaseId = await createLease(
      newApt.roomId,
      await createTenant(newTenantName),
      // 起租日前移一个月：签约时第二期（出账日 = 今天，当天截止不逾期）一并生成
      dayjs.utc().subtract(1, 'month').format('YYYY-MM-DD'),
      800,
    );
    // 新租约首期账单全额收款 → PAID（第二期 PENDING 未结清，供后续用例）
    const newBills = await listBills({ leaseId: newLeaseId });
    const firstNewBill = newBills.items.find(
      (bill) => bill.status === 'UNPAID',
    )!;
    await http()
      .post(`/api/v1/staff/bills/${firstNewBill.id}/payments`)
      .set(account.headers)
      .send({ requestId: randomUUID(), amount: 800, method: 'CASH' })
      .expect(201);
  });

  afterAll(async () => {
    await app.close();
  });

  it('服务端分页：page/pageSize 切片且 total 为全量', async () => {
    const page1 = await listBills({
      leaseId: oldLeaseId,
      page: 1,
      pageSize: 1,
    });
    expect(page1.total).toBe(2);
    expect(page1.items).toHaveLength(1);

    const page2 = await listBills({
      leaseId: oldLeaseId,
      page: 2,
      pageSize: 1,
    });
    expect(page2.items).toHaveLength(1);
    expect(page2.items[0].id).not.toBe(page1.items[0].id);
  });

  it('排序：逾期在前，逾期内部按截止日升序', async () => {
    // 新租约再生成一笔未到期的未来账单不便，这里用旧租约两笔逾期验证内部顺序
    const { items } = await listBills({ leaseId: oldLeaseId, pageSize: 10 });
    expect(items).toHaveLength(2);
    expect(items[0].isOverdue).toBe(true);
    expect(items[1].isOverdue).toBe(true);
    expect(dayjs(items[0].dueDate).isBefore(dayjs(items[1].dueDate))).toBe(
      true,
    );
  });

  it('keyword 匹配房间号与租客姓名', async () => {
    const byRoom = await listBills({ keyword: `${uniq}甲` });
    expect(byRoom.total).toBe(2);
    expect(byRoom.items.every((b) => b.leaseId === oldLeaseId)).toBe(true);

    const byTenant = await listBills({ keyword: `${uniq}乙` });
    expect(byTenant.total).toBe(2);
    expect(byTenant.items.every((b) => b.leaseId === newLeaseId)).toBe(true);
  });

  it('apartmentId / leaseId 过滤', async () => {
    const byApt = await listBills({ apartmentId: newApartmentId });
    expect(byApt.total).toBe(2);
    expect(byApt.items[0].leaseId).toBe(newLeaseId);

    const byLease = await listBills({ leaseId: oldLeaseId });
    expect(byLease.total).toBe(2);
  });

  it('unsettled 只返回未结清账单；status 精确过滤', async () => {
    const unsettled = await listBills({
      leaseId: newLeaseId,
      unsettled: true,
    });
    // 首期已结清；第二期（PENDING 待抄表）未结清
    expect(unsettled.total).toBe(1);

    const paid = await listBills({ leaseId: newLeaseId, status: 'PAID' });
    expect(paid.total).toBe(1);

    const oldUnsettled = await listBills({
      leaseId: oldLeaseId,
      unsettled: true,
    });
    expect(oldUnsettled.total).toBe(2);
  });

  it('status-counts：分段计数并支持筛选', async () => {
    const res = await http()
      .get('/api/v1/staff/bills/status-counts')
      .query({ leaseId: oldLeaseId })
      .set(account.headers)
      .expect(200);
    expect(res.body.data).toEqual({
      all: 2,
      overdue: 2,
      unpaid: 2,
      unverified: 0,
      paid: 0,
    });

    const newRes = await http()
      .get('/api/v1/staff/bills/status-counts')
      .query({ apartmentId: newApartmentId })
      .set(account.headers)
      .expect(200);
    // 首期已 PAID（逾期不计）；第二期 PENDING 当天截止不逾期
    expect(newRes.body.data).toMatchObject({ all: 2, overdue: 0, paid: 1 });
  });

  it('lease-groups：按租约聚合未结账单，逾期分组置顶', async () => {
    const res = await http()
      .get('/api/v1/staff/bills/lease-groups')
      .query({ keyword: uniq })
      .set(account.headers)
      .expect(200);
    const { items, total } = res.body.data as { items: any[]; total: number };
    // 新租约首期已结清；第二期（PENDING 待抄表）未结清也进分组
    expect(total).toBe(2);
    const group = items[0];
    expect(group.leaseId).toBe(oldLeaseId);
    expect(group.roomNo).toBe(oldRoomNo);
    expect(group.apartmentName).toBe(`筛选公寓${uniq}甲`);
    expect(group.tenantName).toBe(oldTenantName);
    expect(group.unsettled).toHaveLength(2);
    expect(group.pendingCount).toBe(1);
    expect(group.totalRemaining).toBe(3000);
    // 可收口径与收款一致：待抄表账单的已确认租金（1500）可先收，缺读数水电不计入
    expect(group.collectibleRemaining).toBe(3000);
    expect(group.hasOverdue).toBe(true);
    expect(group.maxOverdueDays).toBeGreaterThanOrEqual(45);
  });

  it('lease-groups：分页按组切片，total 为分组数', async () => {
    // 新租约第二期待抄表账单已在签约时生成（今天出账，当天截止不逾期）；generate 幂等空转
    const gen = await http()
      .post('/api/v1/staff/bills/generate')
      .set(account.headers)
      .send({ leaseId: newLeaseId })
      .expect(201);
    expect(gen.body.data.billIds).toHaveLength(0);

    const res = await http()
      .get('/api/v1/staff/bills/lease-groups')
      .query({ keyword: uniq, page: 1, pageSize: 1 })
      .set(account.headers)
      .expect(200);
    const { items, total } = res.body.data as { items: any[]; total: number };
    expect(total).toBe(2);
    expect(items).toHaveLength(1);
    // 逾期分组（旧租约）排在第一页
    expect(items[0].leaseId).toBe(oldLeaseId);
    expect(items[0].hasOverdue).toBe(true);
  });

  it('pending-by-lease：按租约聚合待收/可收与逾期标记', async () => {
    // 此时：旧租约 1500 UNPAID 逾期 + 1500 PENDING 逾期；新租约 800 PENDING 未逾期
    const res = await http()
      .get('/api/v1/staff/bills/pending-by-lease')
      .set(account.headers)
      .expect(200);
    const rows = res.body.data as Array<{
      leaseId: string;
      pending: number;
      collectible: number;
      hasOverdue: boolean;
      overdueDays: number;
    }>;
    const oldRow = rows.find((r) => r.leaseId === oldLeaseId);
    expect(oldRow).toMatchObject({
      pending: 3000,
      // 可收=已确认应收−已收：待抄表账单的已确认租金（1500）可先收
      collectible: 3000,
      hasOverdue: true,
    });
    expect(oldRow?.overdueDays).toBeGreaterThanOrEqual(45);

    const newRow = rows.find((r) => r.leaseId === newLeaseId);
    expect(newRow).toMatchObject({
      pending: 800,
      collectible: 800, // 待抄表账单的已确认租金可先收
      hasOverdue: false,
      overdueDays: 0,
    });
  });

  it('pending-summary：待收笔数/金额汇总（共享测试库，断言下限）', async () => {
    const res = await http()
      .get('/api/v1/staff/bills/pending-summary')
      .set(account.headers)
      .expect(200);
    const data = res.body.data as {
      pendingCount: number;
      pendingAmount: number;
      dueTodayCount: number;
      dueTodayAmount: number;
    };
    // 本用例贡献：旧租约 3000 + 新租约 800，共 3 笔未结
    expect(data.pendingCount).toBeGreaterThanOrEqual(3);
    expect(data.pendingAmount).toBeGreaterThanOrEqual(3800);
    expect(data.dueTodayCount).toBeGreaterThanOrEqual(0);
    expect(data.dueTodayAmount).toBeGreaterThanOrEqual(0);
  });
});
