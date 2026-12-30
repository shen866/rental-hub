import request from 'supertest';
import { DataSource } from 'typeorm';
import { businessToday } from '../src/common/utils/date.util';
import {
  createTestApp,
  createUser,
  createApartment,
  activateApartment,
} from './helpers';

const benchmark = process.env.RENTAL_WORKSPACE_SCALE === '1' ? it : it.skip;

/** 每十间保留一间空房，其余房间各有一份同日起租的合同及一张待收租金账单。 */
async function seed(
  db: DataSource,
  apartmentId: string,
  start: number,
  end: number,
) {
  await db.transaction(async (m) => {
    await m.query(
      `INSERT INTO rooms ("apartmentId","roomNo",floor) SELECT $1,n::text,(n-1)/20+1 FROM generate_series($2::int,$3::int) n`,
      [apartmentId, start, end],
    );
    await m.query(
      `UPDATE rooms SET status='OCCUPIED' WHERE "roomNo"::int BETWEEN $1 AND $2 AND "roomNo"::int%10<>0`,
      [start, end],
    );
    await m.query(
      `WITH tenants_added AS (
      INSERT INTO tenants(name,phone,"profileStatus") SELECT "roomNo",'139'||lpad("roomNo",8,'0'),'COMPLETE' FROM rooms
        WHERE status='OCCUPIED' AND "roomNo"::int BETWEEN $1 AND $2 RETURNING id,name)
      INSERT INTO leases(ref,"roomId","tenantId","masterLeaseId","startDate","endDate","rentAmount","waterUnitPrice","powerUnitPrice","depositAmount",status)
        SELECT 'L-'||t.name,r.id,t.id,a."currentMasterLeaseId",$3::date,$3::date+365,1200,4,0.8,1200,'ACTIVE'
        FROM tenants_added t JOIN rooms r ON t.name=r."roomNo" JOIN apartment_overview a ON a.id=r."apartmentId"`,
      [start, end, businessToday()],
    );
    await m.query(
      `INSERT INTO bills("leaseId",ref,name,category,"billingCycleStart","billingDate","periodStart","periodEnd","dueDate","totalAmount","confirmedAmount","paidAmount",status)
      SELECT l.id,'B-'||r."roomNo",'房租','RENT',l."startDate",l."startDate",l."startDate",l."startDate"+29,l."startDate",1200,1200,0,'UNPAID'
      FROM leases l JOIN rooms r ON r.id=l."roomId" WHERE r."roomNo"::int BETWEEN $1 AND $2`,
      [start, end],
    );
  });
}

/** 每个接口预热一次，随后串行采集 20 次 HTTP 请求。建库、造数和断言均不计时。 */
benchmark(
  '经营查询 3 栋 300 间、10 栋 2000 间',
  async () => {
    const app = await createTestApp();
    try {
      const db = app.get(DataSource);
      const { headers } = await createUser(app, 'creator');
      const apartments: Awaited<ReturnType<typeof createApartment>>[] = [];
      for (const [count, perBuilding] of [
        [3, 100],
        [10, 200],
      ]) {
        for (let i = 0; i < count; i++) {
          const previous = apartments[i];
          const apt =
            previous ??
            (await createApartment(app, headers, '同名公寓', String(i)));
          if (!previous) await activateApartment(app, apt.headers, apt.id);
          apartments[i] = apt;
          await apt.run(() =>
            seed(db, apt.id, previous ? 101 : 1, perBuilding),
          );
        }
        const rooms = count * perBuilding;
        const occupied = rooms * 0.9;
        const expected = {
          summary: {
            rooms,
            vacant: rooms - occupied,
            occupiedLeases: occupied,
            collectibleCount: occupied,
            collectibleAmount: occupied * 1200,
          },
          rooms: { total: rooms, vacant: rooms - occupied },
          leases: { total: occupied },
          statements: { total: occupied, collectibleAmount: occupied * 1200 },
        };
        for (const [kind, totals] of Object.entries(expected)) {
          const times: number[] = [];
          for (let i = 0; i <= 20; i++) {
            const start = performance.now();
            const response = await request(app.getHttpServer())
              .post('/api/v1/staff/auth/workspace/' + kind)
              .set(headers)
              .send({ type: 'ALL', requireComplete: true });
            if (i) times.push(performance.now() - start);
            expect(response.status).toBe(200);
            expect(response.body.data).toMatchObject({
              ...totals,
              partial: false,
              scopeCount: count,
            });
          }
          times.sort((a, b) => a - b);
          console.info(
            'workspace',
            rooms,
            kind,
            'p50',
            times[9].toFixed(1),
            'p95',
            times[18].toFixed(1),
            'ms',
          );
        }
      }
    } finally {
      await app.close();
    }
  },
  120000,
);
