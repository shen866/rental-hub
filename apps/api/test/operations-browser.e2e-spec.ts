import { createPaidLease } from './paid-lease.fixture';
import {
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
browserTest(
  '桌面建档与签约，手机收款和退房，双端核账并验证成员会话',
  async () => {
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
      await promisify(execFile)(
        process.execPath,
        ['../client/test/deletion-live.mjs'],
        {
          timeout: browserTimeoutMs,
          env: {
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
