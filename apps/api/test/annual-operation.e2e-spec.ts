import { randomUUID } from 'node:crypto';
import { SchedulerRegistry } from '@nestjs/schedule';
import request from 'supertest';
import { DataSource } from 'typeorm';
import {
  createApartment,
  createMember,
  createTestApp,
  createUser,
  enterFixture,
  nextPhone,
} from './helpers';
import { migrationDatabase } from './postgres.setup';
import { BillingEngineService } from '../src/modules/bills';
import { ExpenseEngineService } from '../src/modules/expenses';
import {
  Expense,
  ExpenseSource,
  ExpenseStatus,
} from '../src/modules/expenses/entities/expense.entity';
import { Lease } from '../src/modules/leases/entities/lease.entity';
import { MeterReading } from '../src/modules/apartments/entities/meter-reading.entity';
import { ExpireMasterLeasesService } from '../src/modules/master-leases/services/expire-master-leases.service';
import type { MonthlyJournalDto } from '../src/modules/ledger/dto/ledger-response.dto';

const start = '2099-01-01',
  end = '2100-12-31',
  base = '/api/v1/staff/';
const rent = 1000,
  deposit = 800,
  cost = 1500;
const buildings = [
  { name: '甲', rooms: 5, occupied: 3 },
  { name: '乙', rooms: 85, occupied: 76 },
  { name: '丙', rooms: 10, occupied: 1 },
];
type Building = (typeof buildings)[number];
type Resident = { id: string; roomId: string; slot: number; start: string };
type Site = Building & {
  id: string;
  roomsList: string[];
  master: string;
  landlord: string;
  residents: Resident[];
};
const cash = (amount: number) => ({
  requestId: randomUUID(),
  amount,
  method: 'CASH',
});

// 预期只取合同和计划事件。三月欠款于四月补收，四月退租，七月补租，十一月丙栋续约免租一个月。
function books(site: Building, month: number) {
  const a = site.name === '甲';
  const count = site.occupied - Number(a && month >= 5 && month <= 6);
  const receivable =
    count * rent + (a && month >= 7 ? 100 : 0) + (a && month === 8 ? 3 : 0);
  const payable =
    (site.name === '丙' && month === 11 ? 0 : cost) +
    (a && month === 3 ? 80 : 0);
  const remaining = a && month === 3 ? 400 : 0;
  return {
    receivable,
    payable,
    grossProfit: receivable - payable,
    remaining,
    received: receivable - remaining + (a && month === 4 ? 400 - 100 : 0),
    paid: payable,
    tenantDepositNet:
      (count -
        Number((a && month === 4) || (site.name === '丙' && month === 10))) *
      deposit,
  };
}
it('D4 十二个月连续经营、逐月导出和跨年期初核对', async () => {
  expect(buildings.reduce((sum, b) => sum + b.rooms, 0)).toBe(100);
  expect(buildings.reduce((sum, b) => sum + b.occupied, 0)).toBe(80);
  const app = await createTestApp();
  try {
    for (const job of app.get(SchedulerRegistry).getCronJobs().values())
      await job.stop();
    jest.useFakeTimers({
      doNotFake: [
        'nextTick',
        'hrtime',
        'performance',
        'queueMicrotask',
        'setImmediate',
        'clearImmediate',
        'setInterval',
        'clearInterval',
        'setTimeout',
        'clearTimeout',
      ],
    });
    const db = app.get(DataSource);
    const api = request(app.getHttpServer());
    async function at(day: string) {
      const time = new Date(day + 'T12:00:00+08:00');
      jest.setSystemTime(time);
      await (
        await migrationDatabase()
      ).query(
        `ALTER TABLE deposit_transactions ALTER COLUMN "createdAt" SET DEFAULT '${time.toISOString()}'::timestamptz`,
      );
    }
    await at(start);
    const owner = await createUser(app, 'creator');
    let headers = owner.headers;
    async function post(path: string, input: object = {}, status = 201) {
      const r = await api
        .post(base + path)
        .set(headers)
        .send(input);
      if (r.status !== status)
        throw new Error(
          new Date().toISOString() + ' ' + path + ' ' + r.status + ' ' + r.text,
        );
      return r.body.data;
    }
    async function session(id: string, account = owner.account) {
      const login = await post('auth/login', {
        account,
        password: 'e2e-pass-123456',
      });
      const result = await api
        .post(base + 'auth/apartment-session')
        .auth(login.accessToken, { type: 'bearer' })
        .send({ apartmentId: id })
        .expect(201);
      return { Authorization: 'Bearer ' + result.body.data.apartmentToken };
    }
    async function contract(site: Site, renew = false) {
      return (
        await post('master-leases', {
          apartmentId: site.id,
          landlordId: site.landlord,
          confirmTakeover: !renew,
          startDate: renew ? '2099-11-01' : start,
          endDate: site.name === '丙' && !renew ? '2099-10-31' : end,
          rentStartDate: renew ? '2099-12-01' : start,
          rentCycle: 'MONTHLY',
          rentAmount: cost,
          depositAmount: 0,
        })
      ).id as string;
    }
    async function sign(site: Site, slot: number, date: string) {
      const roomId = site.roomsList[slot];
      const lease = await post('leases', {
        roomId,
        tenant: { name: site.name + slot, phone: nextPhone() },
        startDate: date,
        endDate:
          site.name === '丙' && date === start
            ? '2099-10-31'
            : site.name === '甲' && slot === 2
              ? '2099-06-30'
              : end,
        rentAmount: rent,
        rentCycle: 'MONTHLY',
        roomDepositAmount: deposit,
        initialWaterReading: 0,
        initialPowerReading: 0,
        waterUnitPrice: 1,
        powerUnitPrice: 1,
        autoRenew: false,
      });
      site.residents.push({ id: lease.id, slot, roomId, start: date });
    }
    const sites: Site[] = [];
    const employees: string[] = [];
    for (const b of buildings) {
      const apt = await createApartment(app, owner.headers, b.name, '年度验收');
      headers = apt.headers;
      enterFixture(app, headers);
      if (b.name === '甲')
        for (let i = 0; i < 5; i++)
          employees.push(
            (await createMember(app, headers, 'operator')).account,
          );
      const rooms = await post('apartments/' + apt.id + '/rooms/batch', {
        rooms: Array.from({ length: b.rooms }, (_, i) => ({
          roomNo: String(i + 101),
        })),
      });
      const site: Site = {
        ...b,
        id: apt.id,
        roomsList: rooms.map((r: { id: string }) => r.id),
        landlord: (
          await post('landlords', { name: '年度房东', phone: nextPhone() })
        ).id,
        master: '',
        residents: [],
      };
      expect(new Set(site.roomsList).size).toBe(b.rooms);
      site.master = await contract(site);
      for (let i = 0; i < b.occupied; i++) await sign(site, i, start);
      sites.push(site);
    }
    const collect = (id: string, amount: number) =>
      post('leases/' + id + '/payments', cash(amount));
    async function bill(day: string) {
      const date = new Date(day);
      expect(
        (await app.get(BillingEngineService).generateCurrentBills(date))
          .failedIds,
      ).toEqual([]);
      expect(
        (await app.get(ExpenseEngineService).generateExpenses(date)).failedIds,
      ).toEqual([]);
    }
    async function meters(site: Site, period: string, day: string) {
      const readings = site.residents
        .filter((r) => r.start !== day)
        .map((r) => {
          const changed = site.name === '甲' && r.slot === 2;
          return {
            leaseId: r.id,
            roomId: r.roomId,
            month: period,
            waterValue: 0,
            powerValue:
              changed && period >= '2099-08'
                ? period === '2099-08'
                  ? 2
                  : 3
                : 0,
            ...(changed && period === '2099-08'
              ? {
                  waterTransition: {
                    kind: 'REPLACEMENT',
                    oldFinalValue: 0,
                    newInitialValue: 0,
                    reason: '换表',
                  },
                }
              : {}),
          };
        });
      if (!readings.length) return;
      const results = await post('meter-readings/batch', { readings });
      expect(results).toHaveLength(readings.length);
      expect(results.filter((r: { success: boolean }) => !r.success)).toEqual(
        [],
      );
      if (site.name === '甲' && period === '2099-08') {
        const swapped = await db.getRepository(MeterReading).findOneByOrFail({
          leaseId: site.residents.find((r) => r.slot === 2)!.id,
          month: new Date(day),
          value: 0,
        });
        await api
          .patch(base + 'meter-readings/' + swapped.id)
          .set(headers)
          .send({ value: 3, reason: '直接改换表记录' })
          .expect(400);
        const reading = await db.getRepository(MeterReading).findOneByOrFail({
          leaseId: site.residents.find((r) => r.slot === 2)!.id,
          value: 2,
        });
        await api
          .patch(base + 'meter-readings/' + reading.id)
          .set(headers)
          .send({ value: 3, reason: '复核表盘' })
          .expect(200);
      }
    }
    async function journal(
      period: string,
      suffix = '',
    ): Promise<MonthlyJournalDto> {
      return (
        await api
          .get(base + 'ledger/journal' + suffix)
          .set(headers)
          .query({ period })
          .expect(200)
      ).body.data;
    }
    const receipts = new Map<string, number>();
    const disbursements = new Map<string, number>();
    async function payExpense(id: string, amount: number) {
      expect(disbursements.has(id)).toBe(false);
      await post('expenses/' + id + '/pay', cash(amount));
      disbursements.set(id, amount);
    }
    const archives = new Map<string, MonthlyJournalDto>();
    let augustPayment = '';
    async function operate(site: Site, month: number, day: string) {
      const a = site.name === '甲';
      const period = day.slice(0, 7);
      if (month === 11 && site.name === '丙') {
        await app
          .get(ExpireMasterLeasesService)
          .expireMasterLeases(new Date(day));
        const previous = site.master;
        site.master = await contract(site, true);
        expect(site.master).not.toBe(previous);
        await sign(site, 0, day);
      }
      if (a && month === 5) {
        const old = site.residents.find((r) => r.slot === 1)!;
        const roomId = site.roomsList[3];
        const moved = await post('leases/' + old.id + '/transfer', {
          targetRoomId: roomId,
          handoverDate: day,
          newEndDate: end,
          finalWaterReading: 0,
          finalPowerReading: 0,
          initialWaterReading: 0,
          initialPowerReading: 0,
          expectedNetAmount: 0,
        });
        expect(moved.checkout.settlementNetAmount).toBe(0);
        Object.assign(old, { id: moved.renewal.leaseId, roomId, start: day });
      }
      if (a && month === 7) {
        const booked = await post('bookings/reserve', {
          roomId: site.roomsList[0],
          requestId: randomUUID(),
          phone: nextPhone(),
          contactName: '取消预订',
          checkInDate: day,
        });
        await api
          .patch(base + 'bookings/' + booked.id + '/close')
          .set(headers)
          .expect(200);
        await sign(site, 0, day);
      }
      await bill(day);
      if (month === 2) await bill(day);
      await meters(site, period, day);
      const due = await db.getRepository(Expense).findBy({
        masterLeaseId: site.master,
        source: ExpenseSource.CONTRACT,
        status: ExpenseStatus.UNPAID,
      });
      expect([site.name, month, due.length]).toEqual([
        site.name,
        month,
        site.name === '丙' && month === 11 ? 0 : 1,
      ]);
      for (const e of due) {
        expect(e.totalAmount).toBe(cost);
        await payExpense(e.id, cost);
      }
      if (a && month === 3) {
        const order = await post('work-orders', {
          type: 'REPAIR',
          apartmentId: site.id,
          roomIds: [site.roomsList[4]],
          description: '换锁',
          affectsRental: false,
          expectedCompletionAt: period + '-05T12:00:00Z',
        });
        await post('work-orders/' + order.id + '/complete', { cost: 80 });
        const accepted = await post('work-orders/' + order.id + '/accept');
        await payExpense(accepted.expenseId, 80);
      }
      for (const r of site.residents) {
        const changed = a && r.slot === 2;
        const amount =
          rent -
          (a && month === 4 && r.slot === 0 ? 100 : 0) +
          (r.start === day && !(a && month === 5) ? deposit : 0) +
          (changed && month >= 7 ? 100 : 0) +
          (changed && month === 8 ? 3 : 0) +
          (changed && month === 3 ? -400 : changed && month === 4 ? 400 : 0);
        const [payment] = await collect(r.id, amount);
        receipts.set(
          payment.id,
          amount - (r.start === day && !(a && month === 5) ? deposit : 0),
        );
        if (changed && month === 8) augustPayment = payment.id;
        if (changed && month === 9) {
          await post('payments/' + augustPayment + '/refunds', cash(50));
          expect((await journal('2099-08')).totals.remaining).toBe(50);
          const [repaid] = await collect(r.id, 50);
          receipts.set(repaid.id, 50);
        }
        if (changed && month === 6)
          await post('leases/' + r.id + '/renew', {
            endDate: end,
            rentAmount: 1100,
          });
      }
      if (a && month === 10) {
        const actor = await session(site.id, employees[0]);
        await api
          .get(base + 'rooms')
          .set(actor)
          .expect(200);
        const [member] = await db.query(
          'SELECT m.id FROM apartment_members m JOIN users u ON u.id=m."userId" WHERE u.account=$1',
          [employees[0]],
        );
        await api
          .delete(base + 'apartment-admin/members/' + member.id)
          .set(headers)
          .expect(200);
        await api
          .get(base + 'rooms')
          .set(actor)
          .expect(401);
        await api
          .get(base + 'rooms')
          .set(await session(site.id, employees[1]))
          .expect(200);
      }
    }
    async function closeApril(site: Site) {
      const [first, second] = site.residents;
      const plan = 'leases/' + first.id + '/checkout-plan';
      await post(plan, {
        terminateDate: '2099-04-30',
        terminationReason: 'MUTUAL',
      });
      const quote = await post(plan + '/payment-quote', {
        finalWaterReading: 0,
        finalPowerReading: 0,
      });
      expect(quote).toMatchObject({ mergedAmount: 100, netAmount: -700 });
      const settled = await post(plan + '/settle', {
        expectedNetAmount: -700,
        finalWaterReading: 0,
        finalPowerReading: 0,
        refundMethod: 'CASH',
      });
      expect(settled.settlementNetAmount).toBe(-700);
      site.residents.shift();
      await post('leases/' + second.id + '/transfer-plan', {
        targetRoomId: site.roomsList[3],
        handoverDate: '2099-05-01',
      });
    }
    async function check(site: Site, month: number, period: string) {
      const expected = books(site, month);
      const exported = await journal(period, '/export');
      expect(exported).toEqual(await journal(period));
      expect({ building: site.name, ...exported.totals }).toMatchObject({
        building: site.name,
        period,
        ...expected,
      });
      const rows = exported.entries;
      const sum = (category: string) =>
        rows
          .filter((e) => e.category === category)
          .reduce((s, e) => s + e.amount, 0);
      for (const entry of rows.filter(
        (e) => e.category === '经营实收' && e.amount > 0,
      )) {
        expect(receipts.get(entry.sourceId!)).toBe(entry.amount);
        receipts.delete(entry.sourceId!);
      }
      for (const entry of rows.filter((e) => e.category === '经营实付')) {
        expect(disbursements.get(entry.sourceId!)).toBe(entry.amount);
        disbursements.delete(entry.sourceId!);
      }
      if (site.name === '甲' && month === 9)
        expect(
          rows.filter((e) => e.amount < 0 && e.category === '经营实收'),
        ).toMatchObject([{ amount: -50 }]);
      expect(sum('经营实收')).toBe(expected.received);
      expect(sum('经营实付')).toBe(expected.paid);
      expect(sum('租客押金')).toBe(expected.tenantDepositNet);
      if (month > 1)
        expect(
          rows.filter((e) => e.day === '期初' && e.category === '租客押金'),
        ).toMatchObject([{ amount: books(site, month - 1).tenantDepositNet }]);
      expect(
        await db
          .getRepository(Expense)
          .countBy({ status: ExpenseStatus.UNPAID }),
      ).toBe(0);
      const occupied = await db
        .getRepository(Lease)
        .findBy({ occupiesRoom: true });
      const assignments = (list: { id: string; roomId: string }[]) =>
        list.map((r) => [r.id, r.roomId]).sort();
      expect(assignments(occupied)).toEqual(assignments(site.residents));
      expect(new Set(occupied.map((r) => r.roomId)).size).toBe(occupied.length);
      expect(
        await db.query('SELECT id FROM payments WHERE "unallocatedAmount"<>0'),
      ).toEqual([]);
      archives.set(site.name + period, exported);
    }
    for (let month = 1; month <= 12; month++) {
      const period = '2099-' + String(month).padStart(2, '0');
      const day = period + '-01';
      await at(day);
      for (const site of sites) {
        headers = await session(site.id);
        enterFixture(app, headers);
        await operate(site, month, day);
      }
      const last = new Date(Date.UTC(2099, month, 0))
        .toISOString()
        .slice(0, 10);
      await at(last);
      for (const site of sites) {
        headers = await session(site.id);
        enterFixture(app, headers);
        if (site.name === '丙' && month === 10) {
          const path = 'leases/' + site.residents[0].id + '/checkout-plan';
          await post(path, { terminateDate: last });
          expect(
            (
              await post(path + '/settle', {
                finalWaterReading: 0,
                finalPowerReading: 0,
                refundMethod: 'CASH',
              })
            ).settlementNetAmount,
          ).toBe(-deposit);
          site.residents = [];
        }
        if (site.name === '甲' && month === 4) await closeApril(site);
        if (site.name === '丙' && month === 12) {
          const path = 'master-leases/' + site.master + '/exit';
          const preview = (
            await api
              .get(base + path + '/preview')
              .set(headers)
              .expect(200)
          ).body.data;
          await post(
            path,
            {
              previewToken: preview.token,
              exitedAt: new Date().toISOString(),
              income: 0,
              expense: 0,
            },
            204,
          );
          site.residents = [];
        }
        await check(site, month, period);
      }
      // 三栋均完成月结后，计划清单中的每笔收付都应匹配到唯一原单。
      expect(disbursements.size).toBe(0);
      expect(receipts.size).toBe(0);
    }
    await at('2100-01-01');
    for (const site of sites) {
      headers = await session(site.id);
      enterFixture(app, headers);
      for (let month = 1; month <= 12; month++) {
        const period = '2099-' + String(month).padStart(2, '0');
        const original = archives.get(site.name + period)!;
        const historical = await journal(period, '/export');
        expect(historical.entries).toEqual(original.entries);
        expect(historical.totals).toMatchObject({
          ...books(site, month),
          remaining: 0,
        });
      }
      expect((await journal('2100-01')).entries).toContainEqual(
        expect.objectContaining({
          day: '期初',
          category: '租客押金',
          amount: books(site, 12).tenantDepositNet,
        }),
      );
    }
    expect(archives.size).toBe(36);
    // 80 间全年，空置两个月，续租半年每月增加 100，换表补 3。押金抵租 100 不产生现金。
    const annual = (
      k: 'receivable' | 'received' | 'payable' | 'paid' | 'grossProfit',
    ) =>
      [...archives.values()].reduce(
        (total, j) => total + Number(j.totals[k]),
        0,
      );
    expect(annual('receivable')).toBe(958603);
    expect(annual('received')).toBe(958503);
    expect(annual('payable')).toBe(52580);
    expect(annual('paid')).toBe(52580);
    expect(annual('grossProfit')).toBe(906023);
  } finally {
    jest.useRealTimers();
    await app.close();
  }
}, 600000);
