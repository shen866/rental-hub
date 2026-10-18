import { INestApplication } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Room } from '../src/modules/apartments/entities/room.entity';
import { Lease } from '../src/modules/leases/entities/lease.entity';
import { MasterLease } from '../src/modules/master-leases/entities/master-lease.entity';
import {
  createTestApp,
  createUserAndOrg,
  randomPhone,
  TestAccount,
} from './helpers';

dayjs.extend(utc);

type LeaseScenario = {
  startMonthsAgo?: number;
  incompleteHandover?: boolean;
};

describe('强制清退（e2e）', () => {
  let app: INestApplication;
  let account: TestAccount;

  beforeAll(async () => {
    app = await createTestApp();
    account = await createUserAndOrg(app, '强制清退测试');
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const today = () => dayjs.utc().startOf('day');

  async function createScenario(leaseScenarios: LeaseScenario[]) {
    const landlord = await http()
      .post('/api/v1/staff/landlords')
      .set(account.headers)
      .send({ name: '强制清退房东', phone: randomPhone() })
      .expect(201);
    const apartment = await http()
      .post('/api/v1/staff/apartments')
      .set(account.headers)
      .send({ name: `强制清退公寓-${randomPhone()}`, address: '清退路 1 号' })
      .expect(201);
    const apartmentId = apartment.body.data.id as string;
    const rooms = await http()
      .post(`/api/v1/staff/apartments/${apartmentId}/rooms/batch`)
      .set(account.headers)
      .send({
        rooms: leaseScenarios.map((_, index) => ({
          roomNo: `${101 + index}`,
          layout: '一室',
        })),
      })
      .expect(201);
    const masterLease = await http()
      .post('/api/v1/staff/master-leases')
      .set(account.headers)
      .send({
        apartmentId,
        landlordId: landlord.body.data.id,
        startDate: today().subtract(2, 'month').format('YYYY-MM-DD'),
        endDate: today().add(1, 'year').format('YYYY-MM-DD'),
        rentCycle: 'MONTHLY',
        rentAmount: 3000,
        depositAmount: 0,
        waterUnitPrice: 4,
        powerUnitPrice: 0.8,
        isDelivered: true,
        status: 'ACTIVE',
      })
      .expect(201);

    const leases: Array<{ leaseId: string; roomId: string }> = [];
    for (const [index, scenario] of leaseScenarios.entries()) {
      const tenant = await http()
        .post('/api/v1/staff/tenants')
        .set(account.headers)
        .send({ name: '强制清退租客', phone: randomPhone() })
        .expect(201);
      const start = today().subtract(scenario.startMonthsAgo ?? 0, 'month');
      const lease = await http()
        .post('/api/v1/staff/leases')
        .set(account.headers)
        .send({
          roomId: rooms.body.data[index].id,
          tenantId: tenant.body.data.id,
          startDate: start.format('YYYY-MM-DD'),
          endDate: start.add(1, 'year').format('YYYY-MM-DD'),
          rentCycle: 'MONTHLY',
          rentAmount: 1500,
          waterUnitPrice: 5,
          powerUnitPrice: 1,
          status: 'ACTIVE',
        })
        .expect(201);
      const leaseId = lease.body.data.id as string;
      if (scenario.incompleteHandover) {
        await app
          .get(DataSource)
          .getRepository(Lease)
          .update(leaseId, {
            importHandover: {
              managementStatus: 'MANAGED',
            } as Lease['importHandover'],
          });
      }
      leases.push({ leaseId, roomId: rooms.body.data[index].id as string });
    }
    return { masterLeaseId: masterLease.body.data.id as string, leases };
  }

  it('固定期限内的租约可完成退租并终止拿房合同', async () => {
    const { masterLeaseId, leases } = await createScenario([{}]);

    const result = await http()
      .post(`/api/v1/staff/master-leases/${masterLeaseId}/force-terminate`)
      .set(account.headers)
      .send({})
      .expect(201);

    expect(result.body.data.terminatedLeases).toEqual([
      { leaseId: leases[0].leaseId },
    ]);
    const dataSource = app.get(DataSource);
    expect(
      await dataSource.getRepository(Lease).findOneByOrFail({
        id: leases[0].leaseId,
      }),
    ).toMatchObject({ status: 'TERMINATED' });
    expect(
      await dataSource.getRepository(Room).findOneByOrFail({
        id: leases[0].roomId,
      }),
    ).toMatchObject({ status: 'VACANT' });
    expect(
      await dataSource.getRepository(MasterLease).findOneByOrFail({
        id: masterLeaseId,
      }),
    ).toMatchObject({ status: 'TERMINATED' });
  });

  it('后续租约失败时保留已完成退租且不终止拿房合同', async () => {
    const { masterLeaseId, leases } = await createScenario([
      {},
      { startMonthsAgo: 1, incompleteHandover: true },
    ]);

    await http()
      .post(`/api/v1/staff/master-leases/${masterLeaseId}/force-terminate`)
      .set(account.headers)
      .send({})
      .expect(400);

    const dataSource = app.get(DataSource);
    expect(
      await dataSource.getRepository(Lease).findOneByOrFail({
        id: leases[0].leaseId,
      }),
    ).toMatchObject({ status: 'TERMINATED' });
    expect(
      await dataSource.getRepository(Room).findOneByOrFail({
        id: leases[0].roomId,
      }),
    ).toMatchObject({ status: 'VACANT' });
    expect(
      await dataSource.getRepository(Lease).findOneByOrFail({
        id: leases[1].leaseId,
      }),
    ).toMatchObject({ status: 'ACTIVE' });
    expect(
      await dataSource.getRepository(Room).findOneByOrFail({
        id: leases[1].roomId,
      }),
    ).toMatchObject({ status: 'OCCUPIED' });
    expect(
      await dataSource.getRepository(MasterLease).findOneByOrFail({
        id: masterLeaseId,
      }),
    ).toMatchObject({ status: 'ACTIVE' });
  });
});
