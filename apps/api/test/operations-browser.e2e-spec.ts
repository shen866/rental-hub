import request from 'supertest';
import { businessToday, startOfDay } from '../src/common/utils/date.util';
import { randomUUID } from 'node:crypto';
import { createApartmentPair } from './apartment-pair.fixture';
import { MasterLease } from '../src/modules/master-leases/entities/master-lease.entity';
import { LeaseCharge } from '../src/modules/bills/entities/lease-charge.entity';
import { Bill } from '../src/modules/bills/entities/bill.entity';
import { createPaidLease, createUnpaidFee } from './paid-lease.fixture';
import {
  activateApartment,
  createApartment,
  createMember,
  createTestApp,
  createUser,
  enterFixture,
} from './helpers';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { DataSource } from 'typeorm';
import {
  Room,
  RoomStatus,
} from '../src/modules/apartments/entities/room.entity';
import { Payment } from '../src/modules/bills/entities/payment.entity';
import { Settlement } from '../src/modules/checkouts/entities/settlement.entity';
import { Deposit } from '../src/modules/deposit-accounts/entities/deposit.entity';
import {
  Lease,
  LeaseStatus,
} from '../src/modules/leases/entities/lease.entity';

const browserTimeoutMs = 150_000;
const browserTest = process.env.E2E_OPERATIONS_BROWSER === '1' ? it : it.skip;
browserTest.each(['leases', 'rooms'])(
  '%s 桌面建档与签约，手机收款和退房，双端核账并验证成员会话',
  async (entry) => {
    const app = await createTestApp();
    try {
      const owner = await createUser(app, 'owner');
      const member = await createMember(app, owner.headers, 'operator');
      enterFixture(app, owner.headers);
      await app
        .get(DataSource)
        .query(
          `UPDATE apartments SET name='青松验收公寓',address='验收路 1 号',"defaultWaterUnitPrice"=4,"defaultPowerUnitPrice"=1`,
        );
      await promisify(execFile)(
        process.execPath,
        ['../client/test/operations-live.mjs'],
        {
          timeout: browserTimeoutMs,
          env: {
            TEST_ENTRY: entry,
            TEST_ACCOUNT: owner.account,
            TEST_MEMBER: member.account,
            PATH: process.env.PATH,
            HOME: process.env.HOME,
            CHROMIUM_PATH: process.env.CHROMIUM_PATH,
            TEST_APP_ORIGIN: await app.getUrl(),
          },
        },
      );
      const db = app.get(DataSource).manager;
      const leases = await db.find(Lease);
      expect(leases).toHaveLength(1);
      const [lease] = leases;
      expect(lease.status).toBe(LeaseStatus.TERMINATED);
      expect(
        await db.findOneByOrFail(Room, { id: lease.roomId }),
      ).toMatchObject({ roomNo: '101', status: RoomStatus.VACANT });
      const where = { leaseId: lease.id };
      expect(await db.findBy(Deposit, where)).toMatchObject([
        { paidAmount: 1800, refundedAmount: 1800 },
      ]);
      expect(await db.findBy(Settlement, where)).toMatchObject([
        { utilityAmount: 45, damageAmount: 100, settlementNetAmount: -1655 },
      ]);
      const cash = await db.findBy(Payment, where);
      expect(cash.map((row) => row.amount).sort((a, b) => a - b)).toEqual([
        -1655, 3600,
      ]);
    } finally {
      await app.close();
    }
  },
  browserTimeoutMs + 20_000,
);

browserTest(
  '误录删除：权限、取消与清理后刷新',
  async () => {
    const app = await createTestApp();
    try {
      const owner = await createUser(app, 'owner');
      const member = await createMember(app, owner.headers, 'administrator');
      enterFixture(app, owner.headers);
      const { apartmentId, id } = await createPaidLease(app, owner.headers, {
        currentApartment: true,
      });
      const db = app.get(DataSource).manager;
      await db.query("UPDATE apartments SET name='删除验收公寓' WHERE id=$1", [
        apartmentId,
      ]);
      const viewer = await createMember(app, owner.headers, ['apartment:view']);
      const lease = await db.findOneByOrFail(Lease, { id });
      const room = await db.findOneByOrFail(Room, {
        apartmentId,
        roomNo: '102',
      });
      const req = request(app.getHttpServer());
      await req
        .post('/api/v1/staff/bookings/reserve')
        .set(owner.headers)
        .send({
          roomId: room.id,
          requestId: randomUUID(),
          contactName: '预订验收',
          phone: '13800008001',
          checkInDate: businessToday(),
        })
        .expect(201);
      await req
        .post('/api/v1/staff/work-orders')
        .set(owner.headers)
        .send({
          apartmentId,
          type: 'REPAIR',
          roomIds: [room.id],
          description: '验收维修水管',
          affectsRental: false,
          expectedCompletionAt: new Date(Date.now() + 86400000).toISOString(),
        })
        .expect(201);
      await promisify(execFile)(
        process.execPath,
        ['../client/test/deletion-live.mjs'],
        {
          timeout: browserTimeoutMs,
          env: {
            TEST_APARTMENT: apartmentId,
            TEST_MASTER: lease.masterLeaseId!,
            TEST_VIEWER: viewer.account,
            TEST_ACCOUNT: owner.account,
            TEST_MEMBER: member.account,
            PATH: process.env.PATH,
            HOME: process.env.HOME,
            CHROMIUM_PATH: process.env.CHROMIUM_PATH,
            TEST_APP_ORIGIN: await app.getUrl(),
          },
        },
      );
      expect(await db.countBy(Room, { apartmentId })).toBe(0);
      expect(await db.countBy(Lease, { id })).toBe(0);
      expect(await db.countBy(Payment, { leaseId: id })).toBe(0);
    } finally {
      await app.close();
    }
  },
  browserTimeoutMs,
);

browserTest(
  '跨寓资金核对：收款成功后响应丢失，单栋流水第二页失败后恢复',
  async () => {
    const { app, a, b, owner, db } = await createApartmentPair();
    try {
      const unpaid = await a.run(() =>
        createPaidLease(app, a.headers, {
          currentApartment: true,
          paymentAmount: 0,
        }),
      );
      const paid = await b.run(() =>
        createPaidLease(app, b.headers, {
          currentApartment: true,
          paymentAmount: 0,
        }),
      );

      const profiles: { apt: string; room: string; phone: string }[] = [];
      for (const [f, target] of [
        [unpaid, a],
        [paid, b],
      ] as const) {
        const lease = (
          await f.req
            .get('/api/v1/staff/leases/' + f.id)
            .set(target.headers)
            .expect(200)
        ).body.data;
        profiles.push({
          apt: target.id,
          room: lease.room.id,
          phone: lease.tenant.phone,
        });
      }
      expect(profiles[0].phone).not.toBe(profiles[1].phone);
      // B 恰好跨过流水页长，A 只有浏览器即将登记的一笔转账。
      for (let i = 0; i < 31; i++) {
        await paid.req
          .post('/api/v1/staff/leases/' + paid.id + '/payments')
          .set(b.headers)
          .send({
            requestId: randomUUID(),
            amount: i === 30 ? 1970 : 1,
            method: 'CASH',
          })
          .expect(201);
      }
      const payments = db.getRepository(Payment);
      const before = await b.run(() => payments.find({ order: { id: 'ASC' } }));
      expect(before).toHaveLength(31);
      await promisify(execFile)(
        process.execPath,
        ['../client/test/cash-live.mjs'],
        {
          timeout: browserTimeoutMs,
          env: {
            TEST_ACCOUNT: owner.account,
            TEST_LEASE: unpaid.id,
            TEST_PROFILES: JSON.stringify(profiles),
            PATH: process.env.PATH,
            HOME: process.env.HOME,
            CHROMIUM_PATH: process.env.CHROMIUM_PATH,
            TEST_APP_ORIGIN: await app.getUrl(),
          },
        },
      );
      expect(await a.run(() => payments.find())).toMatchObject([
        { leaseId: unpaid.id, amount: 125, method: 'BANK_TRANSFER' },
      ]);
      expect(
        await b.run(() => payments.find({ order: { id: 'ASC' } })),
      ).toEqual(before);
    } finally {
      await app.close();
    }
  },
  browserTimeoutMs + 30000,
);

browserTest(
  '工作台切换组合，今日到期名单和待收账单返回后同步销账',
  async () => {
    const { app, a, b, owner, db } = await createApartmentPair();
    try {
      const due = await a.run(() =>
        createPaidLease(app, a.headers, {
          currentApartment: true,
          paymentAmount: 0,
          autoRenew: false,
        }),
      );
      await b.run(() =>
        createPaidLease(app, b.headers, { currentApartment: true }),
      );
      const before = await b.run(() => db.getRepository(Payment).find());
      expect(before).toHaveLength(1);
      const endDate = new Date(businessToday() + 'T00:00:00Z');
      await a.run(() =>
        db
          .getRepository(Lease)
          .update(due.id, { endDate, signedEndDate: endDate }),
      );
      for (const [name, id] of [
        ['在管甲组', a.id],
        ['在管乙组', b.id],
      ]) {
        await due.req
          .post('/api/v1/staff/auth/apartment-groups')
          .auth(owner.token, { type: 'bearer' })
          .send({ name, apartmentIds: [id] })
          .expect(201);
      }
      const viewer = await createMember(app, a.headers, [
        'room:view',
        'apartment:view',
      ]);
      await promisify(execFile)(
        process.execPath,
        ['../client/test/dashboard-live.mjs'],
        {
          timeout: browserTimeoutMs,
          env: {
            TEST_ROOM_VIEWER: viewer.account,
            TEST_ACCOUNT: owner.account,
            PATH: process.env.PATH,
            HOME: process.env.HOME,
            CHROMIUM_PATH: process.env.CHROMIUM_PATH,
            TEST_APP_ORIGIN: await app.getUrl(),
          },
        },
      );
      expect(await a.run(() => db.getRepository(Payment).find())).toMatchObject(
        [{ leaseId: due.id, amount: 2000 }],
      );
      expect(await b.run(() => db.getRepository(Payment).find())).toEqual(
        before,
      );
    } finally {
      await app.close();
    }
  },
  browserTimeoutMs + 30000,
);

browserTest(
  '预约意向按地址、房型和预算匹配后带入预订',
  async () => {
    const app = await createTestApp();
    try {
      const owner = await createUser(app, 'owner');
      const id = enterFixture(app, owner.headers);
      await app
        .get(DataSource)
        .query("UPDATE apartments SET address='验收路 1 号' WHERE id=$1", [id]);
      await activateApartment(app, owner.headers, id, businessToday());
      await request(app.getHttpServer())
        .post('/api/v1/staff/apartments/' + id + '/rooms/batch')
        .set(owner.headers)
        .send({
          rooms: [
            { roomNo: '101', bedroomCount: 2, targetRent: 1950 },
            { roomNo: '102', bedroomCount: 1, targetRent: 1900 },
            { roomNo: '103', bedroomCount: 2, targetRent: 2000 },
          ],
        })
        .expect(201);
      const second = await createApartment(
        app,
        owner.headers,
        '乙栋',
        '验收路 2 号',
      );
      await activateApartment(app, second.headers, second.id, businessToday());
      await request(app.getHttpServer())
        .post('/api/v1/staff/apartments/' + second.id + '/rooms/batch')
        .set(second.headers)
        .send({ rooms: [{ roomNo: '201', bedroomCount: 2, targetRent: 1800 }] })
        .expect(201);
      await request(app.getHttpServer())
        .post('/api/v1/staff/auth/apartment-groups')
        .auth(owner.token, { type: 'bearer' })
        .send({ name: '仅甲栋', apartmentIds: [id] })
        .expect(201);
      await promisify(execFile)(
        process.execPath,
        ['../client/test/visits-live.mjs'],
        {
          timeout: browserTimeoutMs,
          env: {
            TEST_ACCOUNT: owner.account,
            PATH: process.env.PATH,
            HOME: process.env.HOME,
            CHROMIUM_PATH: process.env.CHROMIUM_PATH,
            TEST_APP_ORIGIN: await app.getUrl(),
          },
        },
      );
      expect(
        await second.run(() =>
          app.get(DataSource).query('SELECT "contactName",phone FROM bookings'),
        ),
      ).toEqual([{ contactName: '意向租客', phone: '13900004003' }]);
      expect(
        await app.get(DataSource).query('SELECT id FROM bookings'),
      ).toEqual([]);
    } finally {
      await app.close();
    }
  },
  browserTimeoutMs + 20000,
);

browserTest(
  '追缴尾款、租约与拿房变更更正撤销、合同外费用调价删除',
  async () => {
    const app = await createTestApp();
    try {
      const { account, headers } = await createUser(app, 'owner');
      // 浏览器登录会替换原会话，核账使用独立的只读成员。
      const auditor = await createMember(app, headers, ['bill:view']);
      const viewer = await createMember(app, headers, [
        'apartment:view',
        'lease:view',
        'bill:view',
        'master_lease:view',
      ]);
      enterFixture(app, headers);
      const { id, req, apartmentId, path } = await createPaidLease(
        app,
        headers,
        { currentApartment: true, startDate: businessToday() },
      );
      const db = app.get(DataSource).manager;
      await db.query("UPDATE apartments SET name='变更验收公寓' WHERE id=$1", [
        apartmentId,
      ]);
      const masterId = (await db.findOneByOrFail(Lease, { id })).masterLeaseId!;
      const fee = await createUnpaidFee(app, id, '维修尾款', 20);
      if (!fee.statementId) throw new Error('测试费用未关联账单');
      const bills = '/api/v1/staff/bills/';
      await req
        .post(bills + fee.id + '/write-off')
        .set(headers)
        .send({ note: '确认损失' })
        .expect(201);
      const today = businessToday();
      const future = startOfDay(today).add(3, 'month').format('YYYY-MM-DD');
      for (const [name, startDate] of [
        ['网络服务', today],
        ['预约停车', future],
      ]) {
        await req
          .post(path + '/recurring')
          .set(headers)
          .send({ name, startDate, monthlyAmount: 30 })
          .expect(201);
      }
      for (const target of ['leases/' + id, 'master-leases/' + masterId]) {
        await req
          .post('/api/v1/staff/' + target + '/amendments')
          .set(headers)
          .send({ effectiveDate: future, rentAmount: 1200, reason: '双方约定' })
          .expect(204);
      }
      await promisify(execFile)(
        process.execPath,
        ['../client/test/amendments-live.mjs'],
        {
          timeout: browserTimeoutMs,
          env: {
            TEST_APARTMENT: apartmentId,
            TEST_MASTER: masterId,
            TEST_STATEMENT: fee.statementId,
            TEST_ACCOUNT: account,
            TEST_VIEWER: viewer.account,
            PATH: process.env.PATH,
            HOME: process.env.HOME,
            CHROMIUM_PATH: process.env.CHROMIUM_PATH,
            TEST_APP_ORIGIN: await app.getUrl(),
          },
        },
      );
      expect(
        (
          await req
            .get(bills + fee.id)
            .set(auditor.headers)
            .expect(200)
        ).body.data,
      ).toMatchObject({ recoverableAmount: 15, status: 'WRITTEN_OFF' });
      expect(await db.findBy(LeaseCharge, { leaseId: id })).toMatchObject([
        { name: '网络服务', monthlyAmount: 40 },
      ]);
      expect(
        await db.findBy(Bill, { leaseId: id, name: '网络服务' }),
      ).toMatchObject([{ totalAmount: 30 }]);
      expect(await db.findBy(Payment, { leaseId: id, amount: 5 })).toHaveLength(
        1,
      );
      for (const contract of [
        await db.findOneByOrFail(Lease, { id }),
        await db.findOneByOrFail(MasterLease, { id: masterId }),
      ]) {
        expect(contract.rentChanges).toMatchObject([
          {
            revision: 2,
            rentAmount: 1250,
            reason: '复核租金',
            cancelledAt: expect.anything(),
          },
        ]);
      }
    } finally {
      await app.close();
    }
  },
  browserTimeoutMs + 20000,
);
