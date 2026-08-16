import { INestApplication } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import request from 'supertest';
import { createTestApp, createUserAndOrg, TestAccount } from './helpers';

dayjs.extend(utc);

const utcToday = () => dayjs.utc().format('YYYY-MM-DD');

/** 主流程金额常量：租金 2000 + 管理费 100；押金 2000 + 钥匙 100；水 5 元/吨、电 1 元/度 */
const RENT = 2000;
const FEE = 100;
const ROOM_DEPOSIT = 2000;
const KEY_DEPOSIT = 100;
const WATER_PRICE = 5;
const POWER_PRICE = 1;

describe('Leases & Bills 核心流程 (e2e)', () => {
  let app: INestApplication;
  let account: TestAccount;
  let roomId: string;
  let tenantId: string;
  let leaseId: string;
  const startDate = utcToday();
  const endDate = dayjs.utc(startDate).add(1, 'year').format('YYYY-MM-DD');
  /** 第二期出账日与上期（后付）账期截止日 */
  const nextBillingDate = dayjs.utc(startDate).add(1, 'month');
  const periodEnd = nextBillingDate.subtract(1, 'day').format('YYYY-MM-DD');

  beforeAll(async () => {
    app = await createTestApp();
    account = await createUserAndOrg(app, '租约账单');

    const http = request(app.getHttpServer());
    const apt = await http
      .post('/api/apartments')
      .set(account.headers)
      .send({ name: '租约测试公寓', address: '账单路 2 号' })
      .expect(201);
    const rooms = await http
      .post(`/api/apartments/${apt.body.data.id}/rooms/batch`)
      .set(account.headers)
      .send({
        rooms: [
          { roomNo: '201', layout: '一室一厅' },
          { roomNo: '202', layout: '单间' },
        ],
      })
      .expect(201);
    roomId = rooms.body.data.find((r: any) => r.roomNo === '201').id;
    const tenant = await http
      .post('/api/tenants')
      .set(account.headers)
      .send({ name: '王租', phone: '13800002222' })
      .expect(201);
    tenantId = tenant.body.data.id;
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const listBills = async (status?: string) => {
    const res = await http()
      .get('/api/bills')
      .query(status ? { status } : {})
      .set(account.headers)
      .expect(200);
    return res.body.data as any[];
  };
  const getBill = async (id: string) => {
    const res = await http()
      .get(`/api/bills/${id}`)
      .set(account.headers)
      .expect(200);
    return res.body.data;
  };

  it('创建 ACTIVE 租约：房间置已租，生成押金账单与当期账单', async () => {
    const res = await http()
      .post('/api/leases')
      .set(account.headers)
      .send({
        roomId,
        tenantId,
        startDate,
        endDate,
        rentCycle: 'MONTHLY',
        rentAmount: RENT,
        waterUnitPrice: WATER_PRICE,
        powerUnitPrice: POWER_PRICE,
        roomDepositAmount: ROOM_DEPOSIT,
        keyDepositAmount: KEY_DEPOSIT,
        initialWaterReading: 100,
        initialPowerReading: 200,
        status: 'ACTIVE',
        fees: [{ type: 'MANAGEMENT', name: '管理费', amount: FEE }],
      })
      .expect(201);
    leaseId = res.body.data.id;
    expect(res.body.data.status).toBe('ACTIVE');
    expect(res.body.data.hasExpired).toBe(false);

    const room = await http()
      .get(`/api/rooms/${roomId}`)
      .set(account.headers)
      .expect(200);
    expect(room.body.data.status).toBe('OCCUPIED');

    const bills = await listBills();
    expect(bills).toHaveLength(3);

    const depositBills = bills.filter((b) =>
      b.items.every((i: any) => i.category === 'DEPOSIT'),
    );
    expect(depositBills).toHaveLength(2);
    expect(
      depositBills.map((b) => b.totalAmount).sort((a, b) => a - b),
    ).toEqual([KEY_DEPOSIT, ROOM_DEPOSIT]);

    const rentBill = bills.find((b) =>
      b.items.some((i: any) => i.category === 'RENT'),
    );
    expect(rentBill.status).toBe('UNPAID');
    expect(rentBill.totalAmount).toBe(RENT + FEE);
    // 首期无水电条目（出账日 = 起租日）
    expect(rentBill.items.some((i: any) => i.category === 'UTILITY')).toBe(
      false,
    );
    expect(rentBill.items.find((i: any) => i.name === '管理费').amount).toBe(
      FEE,
    );
  });

  it('非空置房间不能再次签约', async () => {
    await http()
      .post('/api/leases')
      .set(account.headers)
      .send({
        roomId,
        tenantId,
        startDate,
        endDate,
        rentCycle: 'MONTHLY',
        rentAmount: RENT,
        waterUnitPrice: WATER_PRICE,
        powerUnitPrice: POWER_PRICE,
        status: 'ACTIVE',
      })
      .expect(400);
  });

  describe('第二期账单：抄表前后状态与金额', () => {
    let secondBillId: string;

    it('读数缺失时生成 PENDING 账单（水电金额 0）', async () => {
      const gen = await http()
        .post('/api/bills/generate')
        .set(account.headers)
        .send({ leaseId, today: nextBillingDate.format('YYYY-MM-DD') })
        .expect(201);
      expect(gen.body.data.billIds).toHaveLength(1);
      secondBillId = gen.body.data.billIds[0];

      const bill = await getBill(secondBillId);
      expect(bill.status).toBe('PENDING');
      const water = bill.items.find((i: any) => i.name === '水费');
      const power = bill.items.find((i: any) => i.name === '电费');
      expect(water.amount).toBe(0);
      expect(power.amount).toBe(0);
      expect(bill.totalAmount).toBe(RENT + FEE);
    });

    it('PENDING 账单不能收款（400）', async () => {
      await http()
        .post(`/api/bills/${secondBillId}/payments`)
        .set(account.headers)
        .send({ amount: 1, method: 'CASH' })
        .expect(400);
    });

    it('录入抄表读数后自动算费：PENDING → UNPAID', async () => {
      // 上期截止日抄表：水 100→130（30 吨 × 5 = 150），电 200→260（60 度 × 1 = 60）
      const res = await http()
        .post('/api/meter-readings')
        .set(account.headers)
        .send({
          roomId,
          readingDate: periodEnd,
          waterValue: 130,
          powerValue: 260,
        })
        .expect(201);
      expect(res.body.data.pendingBillCount).toBe(1);
      expect(res.body.data.completedBillIds).toContain(secondBillId);

      const bill = await getBill(secondBillId);
      expect(bill.status).toBe('UNPAID');
      expect(bill.items.find((i: any) => i.name === '水费').amount).toBe(150);
      expect(bill.items.find((i: any) => i.name === '电费').amount).toBe(60);
      expect(bill.totalAmount).toBe(RENT + FEE + 150 + 60);
    });

    it('收款含抹零：账单结清为 PAID', async () => {
      const total = RENT + FEE + 150 + 60; // 2310
      await http()
        .post(`/api/bills/${secondBillId}/payments`)
        .set(account.headers)
        .send({ amount: total - 0.5, waiverAmount: 0.5, method: 'WECHAT' })
        .expect(201);

      const bill = await getBill(secondBillId);
      expect(bill.status).toBe('PAID');
      expect(bill.paidAmount).toBe(total);
    });

    it('抹零后实收+抹零不等于剩余应收时拒绝（400）', async () => {
      const bills = await listBills('UNPAID');
      const rentBill = bills.find((b) =>
        b.items.some((i: any) => i.category === 'RENT'),
      );
      await http()
        .post(`/api/bills/${rentBill.id}/payments`)
        .set(account.headers)
        .send({ amount: 100, waiverAmount: 0.5, method: 'CASH' })
        .expect(400);
    });
  });

  describe('租约级收款分摊', () => {
    it('按账期从旧到新分摊，结清首期账单与两笔押金', async () => {
      const totalDue = RENT + FEE + ROOM_DEPOSIT + KEY_DEPOSIT; // 4200
      const res = await http()
        .post(`/api/leases/${leaseId}/payments`)
        .set(account.headers)
        .send({ amount: totalDue, method: 'BANK_TRANSFER' })
        .expect(201);
      // 首期租金账单 2100 + 房间押金 2000 + 钥匙押金 100 → 3 笔收款记录
      expect(res.body.data).toHaveLength(3);

      const unpaid = await listBills('UNPAID');
      expect(unpaid).toHaveLength(0);
      const paid = await listBills('PAID');
      expect(paid).toHaveLength(4);
      expect(paid.every((b) => b.paidAmount === b.totalAmount)).toBe(true);
    });

    it('超额收款被拒绝（400）', async () => {
      await http()
        .post(`/api/leases/${leaseId}/payments`)
        .set(account.headers)
        .send({ amount: 1, method: 'CASH' })
        .expect(400);
    });
  });

  it('退租：租约 TERMINATED、房间恢复空置', async () => {
    const res = await http()
      .post(`/api/leases/${leaseId}/terminate`)
      .set(account.headers)
      .send({ terminateDate: nextBillingDate.format('YYYY-MM-DD') })
      .expect(201);
    expect(res.body.data.leaseId).toBe(leaseId);
    expect(res.body.data.settlementId).toBeTruthy();

    const lease = await http()
      .get(`/api/leases/${leaseId}`)
      .set(account.headers)
      .expect(200);
    expect(lease.body.data.status).toBe('TERMINATED');
    expect(lease.body.data.terminatedAt).toBeTruthy();

    const room = await http()
      .get(`/api/rooms/${roomId}`)
      .set(account.headers)
      .expect(200);
    expect(room.body.data.status).toBe('VACANT');

    // 重复退租 → 400
    await http()
      .post(`/api/leases/${leaseId}/terminate`)
      .set(account.headers)
      .send({ terminateDate: nextBillingDate.format('YYYY-MM-DD') })
      .expect(400);
  });

  describe('DRAFT → activate 流程（房间 202）', () => {
    let draftLeaseId: string;
    let draftRoomId: string;

    it('创建 DRAFT 租约：不出账、房间保持空置', async () => {
      const rooms = await http().get('/api/rooms').set(account.headers);
      draftRoomId = rooms.body.data.find((r: any) => r.roomNo === '202').id;

      const res = await http()
        .post('/api/leases')
        .set(account.headers)
        .send({
          roomId: draftRoomId,
          tenantId,
          startDate,
          endDate,
          rentCycle: 'MONTHLY',
          rentAmount: 1200,
          waterUnitPrice: WATER_PRICE,
          powerUnitPrice: POWER_PRICE,
        })
        .expect(201);
      draftLeaseId = res.body.data.id;
      expect(res.body.data.status).toBe('DRAFT');

      const room = await http()
        .get(`/api/rooms/${draftRoomId}`)
        .set(account.headers)
        .expect(200);
      expect(room.body.data.status).toBe('VACANT');

      const bills = await listBills();
      expect(bills.filter((b) => b.leaseId === draftLeaseId)).toHaveLength(0);
    });

    it('activate：出账（无押金则只有租金账单）、房间置已租', async () => {
      const res = await http()
        .post(`/api/leases/${draftLeaseId}/activate`)
        .set(account.headers)
        .expect(201);
      expect(res.body.data.status).toBe('ACTIVE');

      const room = await http()
        .get(`/api/rooms/${draftRoomId}`)
        .set(account.headers)
        .expect(200);
      expect(room.body.data.status).toBe('OCCUPIED');

      const bills = (await listBills()).filter(
        (b) => b.leaseId === draftLeaseId,
      );
      expect(bills).toHaveLength(1);
      expect(bills[0].status).toBe('UNPAID');
      expect(bills[0].totalAmount).toBe(1200);

      // 重复激活 → 400
      await http()
        .post(`/api/leases/${draftLeaseId}/activate`)
        .set(account.headers)
        .expect(400);
    });

    it('退租后可作废未收账单', async () => {
      await http()
        .post(`/api/leases/${draftLeaseId}/terminate`)
        .set(account.headers)
        .expect(201);

      const bills = (await listBills()).filter(
        (b) => b.leaseId === draftLeaseId,
      );
      const res = await http()
        .post(`/api/bills/${bills[0].id}/void`)
        .set(account.headers)
        .expect(201);
      expect(res.body.data.status).toBe('VOID');
      expect(res.body.data.totalAmount).toBe(0);
    });
  });

  describe('跨组织数据隔离', () => {
    let other: TestAccount;

    beforeAll(async () => {
      other = await createUserAndOrg(app, '其他组织');
    });

    it('他组织令牌访问本组织租约 / 账单 / 房间返回 404', async () => {
      await http().get(`/api/leases/${leaseId}`).set(other.headers).expect(404);
      const bills = await listBills();
      await http()
        .get(`/api/bills/${bills[0].id}`)
        .set(other.headers)
        .expect(404);
      await http().get(`/api/rooms/${roomId}`).set(other.headers).expect(404);
    });

    it('他组织看不到本组织数据，也不能用本组织房间签约', async () => {
      const rooms = await http()
        .get('/api/rooms')
        .set(other.headers)
        .expect(200);
      expect(rooms.body.data).toHaveLength(0);

      const tenants = await http()
        .get('/api/tenants')
        .set(other.headers)
        .expect(200);
      expect(tenants.body.data).toHaveLength(0);

      await http()
        .post('/api/leases')
        .set(other.headers)
        .send({
          roomId,
          tenantId,
          startDate,
          endDate,
          rentCycle: 'MONTHLY',
          rentAmount: 1000,
          waterUnitPrice: 5,
          powerUnitPrice: 1,
        })
        .expect(404);
    });
  });
});
