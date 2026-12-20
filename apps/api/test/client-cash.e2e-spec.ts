import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { businessToday, startOfDay } from '../src/common/utils/date.util';
import { Payment } from '../src/modules/bills/entities/payment.entity';
import { Lease } from '../src/modules/leases/entities/lease.entity';
import { Room } from '../src/modules/apartments/entities/room.entity';
import { Settlement } from '../src/modules/checkouts/entities/settlement.entity';
import { createApartmentPair } from './apartment-pair.fixture';
import { activateApartment, createMember } from './helpers';
import { createPaidLease } from './paid-lease.fixture';

const run = process.env.E2E_CLIENT_CASH === '1' ? it : it.skip;
const base = '/api/v1/staff/';

it('按收款请求号核对，保持原公寓隔离并拒绝无权限读取', async () => {
  const { app, a, b, db } = await createApartmentPair();
  try {
    const payment = await a.run(async () => {
      await createPaidLease(app, a.headers, { currentApartment: true });
      return db.getRepository(Payment).findOneByOrFail({});
    });
    const member = await createMember(app, a.headers, ['room:view']);
    const find = (
      headers: Record<string, string>,
      requestId = payment.requestId,
    ) =>
      request(app.getHttpServer())
        .get(base + 'payments')
        .set(headers)
        .query({ requestId });
    expect((await find(a.headers).expect(200)).body.data.items).toMatchObject([
      { id: payment.id },
    ]);
    expect(
      (await find(a.headers, randomUUID()).expect(200)).body.data.total,
    ).toBe(0);
    expect((await find(b.headers).expect(200)).body.data.total).toBe(0);
    await find(member.headers).expect(403);
    await find(a.headers, 'invalid').expect(400);
  } finally {
    await app.close();
  }
});

run(
  '新版客户端组合签约、收款断网核对、退租结算后只释放原公寓房间',
  async () => {
    const { app, a, b, db } = await createApartmentPair();
    const today = businessToday();
    try {
      const api = request(app.getHttpServer());
      for (const apartment of [a, b]) {
        await activateApartment(app, apartment.headers, apartment.id, today);
        await api
          .post(base + 'apartments/' + apartment.id + '/rooms/batch')
          .set(apartment.headers)
          .send({ rooms: [{ roomNo: '101' }] })
          .expect(201);
      }
      const member = await createMember(app, a.headers, [
        'room:view',
        'lease:view',
        'lease:manage',
        'bill:view',
        'payment:collect',
        'payment:refund',
      ]);
      await db.query(
        `WITH m AS (INSERT INTO apartment_members ("apartmentId","userId") VALUES ($1,$2) RETURNING id),
 r AS (INSERT INTO apartment_roles ("apartmentId",code,name,permissions,system) VALUES ($1,$3,$3,ARRAY['room:view'],false) RETURNING id)
 INSERT INTO apartment_member_roles SELECT $1,m.id,r.id,true FROM m,r`,
        [b.id, member.userId, randomUUID()],
      );
      await api
        .post(base + 'auth/apartment-groups')
        .auth(member.token, { type: 'bearer' })
        .send({ name: '联调组合', apartmentIds: [a.id, b.id] })
        .expect(201);
      await promisify(execFile)(process.execPath, ['test/cash-live.mjs'], {
        cwd: '../client',
        timeout: 90000,
        env: {
          PATH: process.env.PATH,
          HOME: process.env.HOME,
          CHROMIUM_PATH: process.env.CHROMIUM_PATH,
          TEST_APP_ORIGIN: await app.getUrl(),
          ACCOUNT: member.account,
          APT: a.id,
          OTHER: b.id,
          END: startOfDay(today).add(1, 'year').format('YYYY-MM-DD'),
        },
      });
      await a.run(async () => {
        const lease = await db.getRepository(Lease).findOneByOrFail({});
        expect(lease.occupiesRoom).toBe(false);
        expect(
          (await db.getRepository(Room).findOneByOrFail({ id: lease.roomId }))
            .status,
        ).toBe('VACANT');
        const payments = await db
          .getRepository(Payment)
          .findBy({ leaseId: lease.id });
        expect(
          payments
            .filter((p) => p.amount > 0)
            .reduce((sum, p) => sum + p.amount, 0),
        ).toBe(2000);
        expect(
          payments.filter((p) => p.amount < 0).map((p) => p.amount),
        ).toEqual([-1000]);
        expect(
          await db.getRepository(Settlement).findBy({ leaseId: lease.id }),
        ).toMatchObject([{ settlementNetAmount: -1000 }]);
      });
      await b.run(async () => {
        expect(await db.getRepository(Lease).count()).toBe(0);
        expect(await db.getRepository(Payment).count()).toBe(0);
        expect((await db.getRepository(Room).findOneByOrFail({})).status).toBe(
          'VACANT',
        );
      });
    } finally {
      await app.close();
    }
  },
  110000,
);

it('收款重放只记一笔，撤权后旧公寓令牌不能继续收款', async () => {
  const { app, a, db } = await createApartmentPair();
  try {
    const { id } = await a.run(() =>
      createPaidLease(app, a.headers, {
        currentApartment: true,
        paymentAmount: 0,
      }),
    );
    const member = await createMember(app, a.headers, [
      'payment:collect',
      'bill:view',
    ]);
    const requestId = randomUUID();
    const pay = (key: string, amount: number) =>
      request(app.getHttpServer())
        .post(base + 'leases/' + id + '/payments')
        .set(member.headers)
        .send({ requestId: key, method: 'CASH', amount });
    const one = await pay(requestId, 125).expect(201);
    const replay = await pay(requestId, 125).expect(201);
    expect(one.body.data[0].id).toBe(replay.body.data[0].id);
    await pay(requestId, 126).expect(409);
    await db.query(
      'UPDATE apartment_members SET "disabledAt"=now(),"sessionVersion"="sessionVersion"+1 WHERE "userId"=$1 AND "apartmentId"=$2',
      [member.userId, a.id],
    );
    expect([401, 403]).toContain((await pay(randomUUID(), 20)).status);
    await a.run(async () =>
      expect(
        await db.getRepository(Payment).findBy({ leaseId: id }),
      ).toMatchObject([{ requestId, amount: 125 }]),
    );
  } finally {
    await app.close();
  }
});
