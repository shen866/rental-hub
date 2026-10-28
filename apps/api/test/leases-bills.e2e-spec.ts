import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import request from 'supertest';
import {
  createTestApp,
  createUser,
  createUserAndOrg,
  deliverApartment,
  randomPhone,
  seedInitialReadings,
  TestAccount,
} from './helpers';

dayjs.extend(utc);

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
  // 起租日前移一个月：签约时出账上界为服务器当天，首期与第二期（出账日 = 今天）会一并出账
  const startDate = dayjs.utc().subtract(1, 'month').format('YYYY-MM-DD');
  const endDate = dayjs.utc(startDate).add(1, 'year').format('YYYY-MM-DD');
  /** 第二期出账日（起租日 + 1 个月 = 今天） */
  const nextBillingDate = dayjs.utc(startDate).add(1, 'month');

  beforeAll(async () => {
    app = await createTestApp();
    account = await createUserAndOrg(app, '租约账单');

    const req = request(app.getHttpServer());
    const apt = await req
      .post('/api/v1/staff/apartments')
      .set(account.headers)
      .send({
        name: `租约测试公寓-${Date.now()}`,
        address: '账单路 2 号',
      })
      .expect(201);
    const rooms = await req
      .post(`/api/v1/staff/apartments/${apt.body.data.id}/rooms/batch`)
      .set(account.headers)
      .send({
        rooms: [
          { roomNo: '201', layout: '一室一厅' },
          { roomNo: '202', layout: '单间' },
        ],
      })
      .expect(201);
    roomId = rooms.body.data.find((r: any) => r.roomNo === '201').id;
    // 公寓须先完成拿房交付（DELIVERED）才可签约
    await deliverApartment(app, account.headers, apt.body.data.id);
    const tenant = await req
      .post('/api/v1/staff/tenants')
      .set(account.headers)
      .send({ name: '王租', phone: randomPhone() })
      .expect(201);
    tenantId = tenant.body.data.id;
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const listBills = async (status?: string, byLeaseId: string = leaseId) => {
    const res = await http()
      .get('/api/v1/staff/bills')
      .query(status ? { status, pageSize: 1000 } : { pageSize: 1000 })
      .set(account.headers)
      .expect(200);
    return (res.body.data.items as any[]).filter(
      (b) => b.leaseId === byLeaseId,
    );
  };
  const getBill = async (id: string) => {
    const res = await http()
      .get(`/api/v1/staff/bills/${id}`)
      .set(account.headers)
      .expect(200);
    return res.body.data;
  };

  it('创建 ACTIVE 租约：房间置已租，首期账单并入押金与当期费用', async () => {
    const feeTypes = await http()
      .get('/api/v1/staff/fee-types')
      .set(account.headers)
      .expect(200);
    const managementFeeTypeId = feeTypes.body.data.find(
      (feeType: { name: string; id: string }) => feeType.name === '管理费',
    ).id as string;
    const res = await http()
      .post('/api/v1/staff/leases')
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
        status: 'ACTIVE',
        fees: [{ feeTypeId: managementFeeTypeId, amount: FEE }],
      })
      .expect(201);
    leaseId = res.body.data.id;
    await seedInitialReadings(app, leaseId, 100, 200);
    expect(res.body.data.status).toBe('ACTIVE');
    expect(res.body.data.hasExpired).toBe(false);

    const room = await http()
      .get(`/api/v1/staff/rooms/${roomId}`)
      .set(account.headers)
      .expect(200);
    expect(room.body.data.status).toBe('OCCUPIED');

    const bills = await listBills();
    // 统一账单口径：两期周期账单（首期含押金、UNPAID；第二期 PENDING 待抄表），无独立押金账单
    expect(bills).toHaveLength(2);

    const rentBill = bills.find(
      (b) =>
        b.items.some((i: any) => i.category === 'RENT') &&
        dayjs.utc(b.billingDate).format('YYYY-MM-DD') === startDate,
    );
    expect(rentBill.status).toBe('UNPAID');
    expect(rentBill.totalAmount).toBe(RENT + FEE + ROOM_DEPOSIT + KEY_DEPOSIT);
    // 首期无水电条目（出账日 = 起租日）
    expect(rentBill.items.some((i: any) => i.category === 'UTILITY')).toBe(
      false,
    );
    expect(rentBill.items.find((i: any) => i.name === '管理费').amount).toBe(
      FEE,
    );
    // 押金以条目并入首期账单
    const depositItems = rentBill.items.filter(
      (i: any) => i.category === 'DEPOSIT',
    );
    expect(
      depositItems
        .map((i: any) => i.amount)
        .sort((a: number, b: number) => a - b),
    ).toEqual([KEY_DEPOSIT, ROOM_DEPOSIT]);
  });

  it('非空置房间不能再次签约', async () => {
    await http()
      .post('/api/v1/staff/leases')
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

  it('并发签约同一房间时仅创建一份生效租约', async () => {
    const apartment = await http()
      .post('/api/v1/staff/apartments')
      .set(account.headers)
      .send({ name: `并发签约公寓-${Date.now()}`, address: '并发路 1 号' })
      .expect(201);
    const apartmentId = apartment.body.data.id as string;
    const rooms = await http()
      .post(`/api/v1/staff/apartments/${apartmentId}/rooms/batch`)
      .set(account.headers)
      .send({ rooms: [{ roomNo: '101', layout: '单间' }] })
      .expect(201);
    const concurrentRoomId = rooms.body.data[0].id as string;
    await deliverApartment(app, account.headers, apartmentId);
    const sign = () =>
      http().post('/api/v1/staff/leases').set(account.headers).send({
        roomId: concurrentRoomId,
        tenantId,
        startDate,
        endDate,
        rentCycle: 'MONTHLY',
        rentAmount: RENT,
        waterUnitPrice: WATER_PRICE,
        powerUnitPrice: POWER_PRICE,
        status: 'ACTIVE',
      });

    const responses = await Promise.all([sign(), sign()]);

    expect(responses.filter((res) => res.status === 201)).toHaveLength(1);
    expect(responses.filter((res) => res.status !== 201)).toHaveLength(1);
    const leases = await http()
      .get('/api/v1/staff/leases')
      .query({ roomId: concurrentRoomId, pageSize: 1000 })
      .set(account.headers)
      .expect(200);
    expect(leases.body.data.items).toHaveLength(1);
  });

  describe('第二期账单：抄表前后状态与金额', () => {
    let secondBillId: string;

    it('读数缺失时第二期账单为 PENDING（水电金额 0）', async () => {
      // 第二期（出账日 = 今天）已在签约时随出账上界一并生成；手动 generate 幂等空转
      const gen = await http()
        .post('/api/v1/staff/bills/generate')
        .set(account.headers)
        .send({ leaseId })
        .expect(201);
      expect(gen.body.data.billIds).toHaveLength(0);

      const pending = await listBills('PENDING');
      expect(pending).toHaveLength(1);
      secondBillId = pending[0].id;

      const bill = await getBill(secondBillId);
      expect(bill.status).toBe('PENDING');
      const water = bill.items.find((i: any) => i.name === '水费');
      const power = bill.items.find((i: any) => i.name === '电费');
      expect(water.amount).toBe(0);
      expect(power.amount).toBe(0);
      expect(bill.totalAmount).toBe(RENT + FEE);
    });

    it('PENDING 账单可先收已确认金额，未确认部分不可超收', async () => {
      // 租金与管理费已确认可先收；水电缺读数金额未定，超收被拒绝
      await http()
        .post(`/api/v1/staff/bills/${secondBillId}/payments`)
        .set(account.headers)
        .send({ requestId: randomUUID(), amount: 1, method: 'CASH' })
        .expect(201);
      const afterFirst = await getBill(secondBillId);
      expect(afterFirst.paidAmount).toBe(1);
      expect(afterFirst.status).toBe('PENDING');

      await http()
        .post(`/api/v1/staff/bills/${secondBillId}/payments`)
        .set(account.headers)
        .send({ requestId: randomUUID(), amount: RENT + FEE, method: 'CASH' })
        .expect(400);
    });

    it('历史补抄必须绑定目标租约，录入后自动算费：PENDING → UNPAID', async () => {
      await http()
        .post('/api/v1/staff/meter-readings')
        .set(account.headers)
        .send({
          roomId,
          month: nextBillingDate.subtract(1, 'month').format('YYYY-MM'),
          waterValue: 130,
          powerValue: 260,
        })
        .expect(400);
      // 上期截止日抄表：水 100→130（30 吨 × 5 = 150），电 200→260（60 度 × 1 = 60）
      const res = await http()
        .post('/api/v1/staff/meter-readings')
        .set(account.headers)
        .send({
          roomId,
          leaseId,
          month: nextBillingDate.format('YYYY-MM'),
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

    it('更正抄表读数：留痕并重算账单，改回后金额还原', async () => {
      const readings = await http()
        .get('/api/v1/staff/meter-readings')
        .query({ roomId, pageSize: 100 })
        .set(account.headers)
        .expect(200);
      const powerReading = (readings.body.data.items as any[]).find(
        (reading) => reading.meterType === 'POWER' && reading.value === 260,
      );
      expect(powerReading).toBeTruthy();

      const corrected = await http()
        .patch(`/api/v1/staff/meter-readings/${powerReading.id}`)
        .set(account.headers)
        .send({ value: 230, reason: '电表末位多录一个 0' })
        .expect(200);
      expect(corrected.body.data.recalculatedBillIds).toContain(secondBillId);
      expect(corrected.body.data.reading).toMatchObject({
        value: 230,
        previousValue: 260,
        correctionNote: '电表末位多录一个 0',
      });
      expect(corrected.body.data.reading.correctedAt).toBeTruthy();

      const bill = await getBill(secondBillId);
      expect(bill.items.find((i: any) => i.name === '电费').amount).toBe(30);
      expect(bill.totalAmount).toBe(RENT + FEE + 150 + 30);

      // 只改数值不得移动读数归属月份
      const reread = await http()
        .get('/api/v1/staff/meter-readings')
        .query({ roomId, pageSize: 100 })
        .set(account.headers)
        .expect(200);
      const stored = (reread.body.data.items as any[]).find(
        (reading) => reading.id === powerReading.id,
      );
      expect(dayjs(stored.month).format('YYYY-MM')).toBe(
        nextBillingDate.format('YYYY-MM'),
      );

      // 改回实际读数，保证后续用例金额口径不变
      await http()
        .patch(`/api/v1/staff/meter-readings/${powerReading.id}`)
        .set(account.headers)
        .send({ value: 260, reason: '更正有误，改回实际读数' })
        .expect(200);
      const restored = await getBill(secondBillId);
      expect(restored.items.find((i: any) => i.name === '电费').amount).toBe(
        60,
      );
      expect(restored.totalAmount).toBe(RENT + FEE + 150 + 60);
    });

    it('收款含减免：账单结清为 PAID', async () => {
      const total = RENT + FEE + 150 + 60; // 2310
      const paidBefore = 1; // 待抄表阶段已先收的确认金额
      await http()
        .post(`/api/v1/staff/bills/${secondBillId}/payments`)
        .set(account.headers)
        .send({
          requestId: randomUUID(),
          amount: total - paidBefore - 0.5,
          discountAmount: 0.5,
          method: 'WECHAT',
        })
        .expect(201);

      const bill = await getBill(secondBillId);
      expect(bill.status).toBe('PAID');
      expect(bill.paidAmount).toBe(total);
    });

    it('收款加减免超过剩余应收时拒绝（400）', async () => {
      const bills = await listBills('UNPAID');
      const rentBill = bills.find((b) =>
        b.items.some((i: any) => i.category === 'RENT'),
      );
      const remaining = rentBill.totalAmount - rentBill.paidAmount;
      await http()
        .post(`/api/v1/staff/bills/${rentBill.id}/payments`)
        .set(account.headers)
        .send({
          requestId: randomUUID(),
          amount: remaining + 1,
          discountAmount: 0.5,
          method: 'CASH',
        })
        .expect(400);
    });
  });

  describe('租约级收款分摊', () => {
    it('按账期从旧到新分摊，结清首期含押金账单', async () => {
      const totalDue = RENT + FEE + ROOM_DEPOSIT + KEY_DEPOSIT; // 4200
      const input = {
        requestId: randomUUID(),
        amount: totalDue,
        method: 'BANK_TRANSFER',
      };
      const res = await http()
        .post(`/api/v1/staff/leases/${leaseId}/payments`)
        .set(account.headers)
        .send(input)
        .expect(201);
      const replay = await http()
        .post(`/api/v1/staff/leases/${leaseId}/payments`)
        .set(account.headers)
        .send(input)
        .expect(201);
      expect(replay.body.data).toEqual(res.body.data);
      await http()
        .post(`/api/v1/staff/leases/${leaseId}/payments`)
        .set(account.headers)
        .send({ ...input, amount: totalDue - 1 })
        .expect(409);
      // 首期合并账单（房租 + 管理费 + 房间/钥匙押金）→ 1 笔收款记录
      expect(res.body.data).toHaveLength(1);

      const unpaid = await listBills('UNPAID');
      expect(unpaid).toHaveLength(0);
      const paid = await listBills('PAID');
      expect(paid).toHaveLength(2);
      expect(paid.every((b) => b.paidAmount === b.totalAmount)).toBe(true);
    });

    it('超额收款被拒绝（400）', async () => {
      await http()
        .post(`/api/v1/staff/leases/${leaseId}/payments`)
        .set(account.headers)
        .send({ requestId: randomUUID(), amount: 1, method: 'CASH' })
        .expect(400);
    });
  });

  it('退租：租约 TERMINATED、房间恢复空置', async () => {
    const res = await http()
      .post(`/api/v1/staff/leases/${leaseId}/terminate`)
      .set(account.headers)
      .send({
        terminationReason: 'MUTUAL',
        terminateDate: nextBillingDate.format('YYYY-MM-DD'),
      })
      .expect(201);
    expect(res.body.data.leaseId).toBe(leaseId);
    expect(res.body.data.settlementId).toBeTruthy();
    // 账期首日退租：租金按完整月计（无调整），两笔押金全额退付，结算账单净退 2100
    expect(res.body.data.rentAdjustmentAmount).toBe(0);
    expect(res.body.data.depositReturnedAmount).toBe(
      ROOM_DEPOSIT + KEY_DEPOSIT,
    );
    expect(res.body.data.settlementNetAmount).toBe(
      -(ROOM_DEPOSIT + KEY_DEPOSIT),
    );
    const settlementBill = await getBill(res.body.data.settlementBillId);
    expect(settlementBill.source).toBe('SETTLEMENT');
    expect(settlementBill.totalAmount).toBe(-(ROOM_DEPOSIT + KEY_DEPOSIT));
    expect(settlementBill.items.some((i: any) => i.category === 'RENT')).toBe(
      false,
    );

    const lease = await http()
      .get(`/api/v1/staff/leases/${leaseId}`)
      .set(account.headers)
      .expect(200);
    expect(lease.body.data.status).toBe('TERMINATED');
    expect(lease.body.data.terminatedAt).toBeTruthy();

    const room = await http()
      .get(`/api/v1/staff/rooms/${roomId}`)
      .set(account.headers)
      .expect(200);
    expect(room.body.data.status).toBe('VACANT');

    // 重复退租 → 400
    await http()
      .post(`/api/v1/staff/leases/${leaseId}/terminate`)
      .set(account.headers)
      .send({
        terminationReason: 'MUTUAL',
        terminateDate: nextBillingDate.format('YYYY-MM-DD'),
      })
      .expect(400);
  });

  describe('DRAFT → activate 流程（房间 202）', () => {
    let draftLeaseId: string;
    let draftRoomId: string;

    it('创建 DRAFT 租约：不出账、房间保持空置', async () => {
      const rooms = await http()
        // 房间列表为服务端分页，取满上限以定位到目标房间
        .get('/api/v1/staff/rooms?pageSize=1000')
        .set(account.headers);
      draftRoomId = rooms.body.data.items.find(
        (r: any) => r.roomNo === '202',
      ).id;

      const res = await http()
        .post('/api/v1/staff/leases')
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
          // 显式无押金（B-5 后缺省为 2 倍房租）
          roomDepositAmount: 0,
          keyDepositAmount: 0,
        })
        .expect(201);
      draftLeaseId = res.body.data.id;
      expect(res.body.data.status).toBe('DRAFT');

      const room = await http()
        .get(`/api/v1/staff/rooms/${draftRoomId}`)
        .set(account.headers)
        .expect(200);
      expect(room.body.data.status).toBe('VACANT');

      const bills = await listBills();
      expect(bills.filter((b) => b.leaseId === draftLeaseId)).toHaveLength(0);
    });

    it('activate：出首期账单，缺读数时第二期待抄表且不虚构零初读', async () => {
      const res = await http()
        .post(`/api/v1/staff/leases/${draftLeaseId}/activate`)
        .set(account.headers)
        .expect(201);
      expect(res.body.data.status).toBe('ACTIVE');

      const room = await http()
        .get(`/api/v1/staff/rooms/${draftRoomId}`)
        .set(account.headers)
        .expect(200);
      expect(room.body.data.status).toBe('OCCUPIED');

      const bills = await listBills(undefined, draftLeaseId);
      expect(bills).toHaveLength(2);
      expect(bills[0].status).toBe('UNPAID');
      expect(bills[0].totalAmount).toBe(1200);
      expect(bills[1].status).toBe('PENDING');
      expect(bills[1].totalAmount).toBe(1200);

      // 重复激活 → 400
      await http()
        .post(`/api/v1/staff/leases/${draftLeaseId}/activate`)
        .set(account.headers)
        .expect(400);
    });

    it('退租后未完成账单保留待收（统一结算缺省）', async () => {
      await http()
        .post(`/api/v1/staff/leases/${draftLeaseId}/terminate`)
        .set(account.headers)
        .send({ terminationReason: 'MUTUAL' })
        .expect(201);

      const bills = await listBills(undefined, draftLeaseId);
      expect(bills.length).toBeGreaterThan(0);
      expect(bills.some((bill: any) => bill.status === 'WRITTEN_OFF')).toBe(
        false,
      );
      const rentBill = bills.find(
        (bill: any) =>
          Number(bill.totalAmount) === 1200 && bill.status === 'UNPAID',
      );
      expect(rentBill.status).toBe('UNPAID');
      await http()
        .post(`/api/v1/staff/bills/${rentBill.id}/payments`)
        .set(account.headers)
        .send({ requestId: randomUUID(), amount: 1200, method: 'CASH' })
        .expect(201);
    });
  });

  describe('批量抄表与批量补录（房间 301/302）', () => {
    let batchLeaseId: string;
    let batchRoomAId: string;
    let batchRoomBId: string;
    let period2BillId: string;
    // 起租日前移两个月：签约时出账上界（今天）直接补出两期 PENDING 待抄表账单
    const start = dayjs.utc().subtract(2, 'month').format('YYYY-MM-DD');
    const missingRoomId = '00000000-0000-4000-8000-000000000000';
    const missingBillId = '00000000-0000-4000-8000-000000000001';

    beforeAll(async () => {
      const apt = await http()
        .post('/api/v1/staff/apartments')
        .set(account.headers)
        .send({ name: `批量抄表公寓-${Date.now()}`, address: '批量路 1 号' })
        .expect(201);
      const rooms = await http()
        .post(`/api/v1/staff/apartments/${apt.body.data.id}/rooms/batch`)
        .set(account.headers)
        .send({
          rooms: [
            { roomNo: '301', layout: '一室一厅' },
            { roomNo: '302', layout: '单间' },
          ],
        })
        .expect(201);
      batchRoomAId = rooms.body.data.find((r: any) => r.roomNo === '301').id;
      batchRoomBId = rooms.body.data.find((r: any) => r.roomNo === '302').id;
      await deliverApartment(app, account.headers, apt.body.data.id);
      const tenant = await http()
        .post('/api/v1/staff/tenants')
        .set(account.headers)
        .send({ name: '李批量', phone: randomPhone() })
        .expect(201);

      const createLease = async (roomId: string) => {
        const res = await http()
          .post('/api/v1/staff/leases')
          .set(account.headers)
          .send({
            roomId,
            tenantId: tenant.body.data.id,
            startDate: start,
            endDate: dayjs.utc(start).add(1, 'year').format('YYYY-MM-DD'),
            rentCycle: 'MONTHLY',
            rentAmount: 1200,
            waterUnitPrice: WATER_PRICE,
            powerUnitPrice: POWER_PRICE,
            roomDepositAmount: 0,
            keyDepositAmount: 0,
            status: 'ACTIVE',
          })
          .expect(201);
        const leaseId = res.body.data.id as string;
        await seedInitialReadings(app, leaseId, 100, 200);
        return leaseId;
      };
      batchLeaseId = await createLease(batchRoomAId);
      await createLease(batchRoomBId);
    });

    it('两期待抄表账单（PENDING、水电金额 0）在签约时已生成', async () => {
      // 手动 generate 幂等空转：两期均已在签约补出账时生成
      const gen = await http()
        .post('/api/v1/staff/bills/generate')
        .set(account.headers)
        .send({ leaseId: batchLeaseId })
        .expect(201);
      expect(gen.body.data.billIds).toHaveLength(0);

      const pending = (await listBills('PENDING', batchLeaseId)).sort(
        (a, b) =>
          dayjs(a.billingDate).valueOf() - dayjs(b.billingDate).valueOf(),
      );
      expect(pending).toHaveLength(2);
      expect(pending.every((b) => b.totalAmount === 1200)).toBe(true);
      period2BillId = pending[0].id;
    });

    it('批量补录两期读数：逐期算费转待收，金额正确', async () => {
      const pending = (await listBills('PENDING', batchLeaseId)).sort(
        (a, b) =>
          dayjs(a.billingDate).valueOf() - dayjs(b.billingDate).valueOf(),
      );
      const res = await http()
        .post('/api/v1/staff/bills/utility-readings/batch')
        .set(account.headers)
        .send({
          items: [
            {
              billId: pending[0].id,
              previousWater: 100,
              currentWater: 130,
              previousPower: 200,
              currentPower: 260,
            },
            {
              billId: pending[1].id,
              previousWater: 130,
              currentWater: 170,
              previousPower: 260,
              currentPower: 330,
            },
          ],
        })
        .expect(201);
      expect(res.body.data).toEqual([
        { billId: pending[0].id, success: true },
        { billId: pending[1].id, success: true },
      ]);

      // 第二期：水 100→130（30×5=150）、电 200→260（60×1=60）
      const bill2 = await getBill(pending[0].id);
      expect(bill2.status).toBe('UNPAID');
      expect(bill2.items.find((i: any) => i.name === '水费').amount).toBe(150);
      expect(bill2.items.find((i: any) => i.name === '电费').amount).toBe(60);
      expect(bill2.totalAmount).toBe(1200 + 150 + 60);
      // 第三期：水 130→170（40×5=200）、电 260→330（70×1=70）
      const bill3 = await getBill(pending[1].id);
      expect(bill3.status).toBe('UNPAID');
      expect(bill3.items.find((i: any) => i.name === '水费').amount).toBe(200);
      expect(bill3.items.find((i: any) => i.name === '电费').amount).toBe(70);
      expect(bill3.totalAmount).toBe(1200 + 200 + 70);
    });

    it('批量补录含不存在账单：好账单幂等成功、坏账单逐条报错', async () => {
      const res = await http()
        .post('/api/v1/staff/bills/utility-readings/batch')
        .set(account.headers)
        .send({
          items: [
            {
              billId: period2BillId,
              previousWater: 100,
              currentWater: 130,
              previousPower: 200,
              currentPower: 260,
            },
            {
              billId: missingBillId,
              previousWater: 1,
              currentWater: 2,
              previousPower: 1,
              currentPower: 2,
            },
          ],
        })
        .expect(201);
      expect(res.body.data[0]).toEqual({
        billId: period2BillId,
        success: true,
      });
      expect(res.body.data[1]).toEqual({
        billId: missingBillId,
        success: false,
        error: '账单不存在',
      });
    });

    it('批量录入读数：好房间成功、不存在的房间逐条报错不互相影响', async () => {
      // 使用尚未录入的下一月份，验证批量接口逐房间独立处理
      const month = dayjs.utc(start).add(3, 'month').format('YYYY-MM');
      const res = await http()
        .post('/api/v1/staff/meter-readings/batch')
        .set(account.headers)
        .send({
          readings: [
            {
              roomId: batchRoomAId,
              month,
              waterValue: 180,
              powerValue: 340,
            },
            {
              roomId: batchRoomBId,
              month,
              waterValue: 110,
              powerValue: 220,
            },
            {
              roomId: missingRoomId,
              month,
              waterValue: 1,
              powerValue: 1,
            },
          ],
        })
        .expect(201);
      expect(res.body.data).toHaveLength(3);
      expect(res.body.data[0]).toEqual({
        roomId: batchRoomAId,
        success: true,
      });
      expect(res.body.data[1]).toEqual({
        roomId: batchRoomBId,
        success: true,
      });
      expect(res.body.data[2]).toEqual({
        roomId: missingRoomId,
        success: false,
        error: '房间不存在',
      });
    });
  });

  describe('权限控制（独立部署）', () => {
    /** 未分配角色的普通用户 */
    let plain: { token: string; userId: string };

    beforeAll(async () => {
      plain = await createUser(app);
    });

    it('无角色用户访问业务接口返回 403', async () => {
      const headers = { Authorization: `Bearer ${plain.token}` };
      await http().get('/api/v1/staff/leases').set(headers).expect(403);
      await http().get('/api/v1/staff/bills').set(headers).expect(403);
      await http().get('/api/v1/staff/rooms').set(headers).expect(403);
      await http()
        .post('/api/v1/staff/leases')
        .set(headers)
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
        .expect(403);
    });
  });
});
