import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { ApartmentsService } from '../src/modules/apartments';
import {
  Apartment,
  ApartmentStatus,
} from '../src/modules/apartments/entities/apartment.entity';
import {
  Room,
  RoomStatus,
} from '../src/modules/apartments/entities/room.entity';
import { businessDateStart, startOfDay } from '../src/common/utils/date.util';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../src/modules/master-leases/entities/master-lease.entity';
import { ExpireMasterLeasesService } from '../src/modules/master-leases/services/expire-master-leases.service';
import { createTestApp, createUserAndOrg, randomPhone } from './helpers';

describe('拿房合同三状态与公寓使用权 (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let headers: Record<string, string>;
  const today = startOfDay(businessDateStart());

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    headers = (await createUserAndOrg(app)).headers;
  });

  afterAll(async () => {
    await app.close();
  });

  /** 建立未经营公寓，直接录入线下已签合同。 */
  async function recordContract() {
    const req = request(app.getHttpServer());
    const landlord = await req
      .post('/api/v1/staff/landlords')
      .set(headers)
      .send({ name: '合同状态测试房东', phone: randomPhone() })
      .expect(201);
    const apartment = await req
      .post('/api/v1/staff/apartments')
      .set(headers)
      .send({ name: `合同状态测试-${randomUUID()}`, address: '测试地址' })
      .expect(201);
    const apartmentId = apartment.body.data.id as string;
    await req
      .post(`/api/v1/staff/apartments/${apartmentId}/rooms/batch`)
      .set(headers)
      .send({ rooms: [{ roomNo: '101', bedroomCount: 1, livingRoomCount: 0 }] })
      .expect(201);
    const payload = {
      apartmentId,
      landlordId: landlord.body.data.id as string,
      startDate: today.format('YYYY-MM-DD'),
      endDate: today.add(1, 'year').format('YYYY-MM-DD'),
      rentStartDate: today.add(1, 'day').format('YYYY-MM-DD'),
      rentCycle: 'MONTHLY',
      rentAmount: 1000,
      depositAmount: 0,
      utilityBillingMode: 'LANDLORD_BILL',
    };
    const result = await req
      .post('/api/v1/staff/master-leases')
      .set(headers)
      .send(payload)
      .expect(201);
    return {
      apartmentId,
      id: result.body.data.id as string,
      payload,
      result: result.body.data as MasterLease,
    };
  }

  it('录入直接生效，房间自动可出租；没有激活、草稿作废、续租或交付端点', async () => {
    const fixture = await recordContract();
    expect(fixture.result.status).toBe(MasterLeaseStatus.ACTIVE);
    expect(fixture.result).not.toHaveProperty('deliveryDate');
    expect(
      await dataSource
        .getRepository(Apartment)
        .findOneByOrFail({ id: fixture.apartmentId }),
    ).toMatchObject({
      status: ApartmentStatus.OPERATING,
      currentMasterLeaseId: fixture.id,
    });
    expect(
      await dataSource
        .getRepository(Room)
        .findOneByOrFail({ apartmentId: fixture.apartmentId }),
    ).toMatchObject({ status: RoomStatus.VACANT });
    for (const action of ['activate', 'void', 'renew']) {
      await request(app.getHttpServer())
        .post(`/api/v1/staff/master-leases/${fixture.id}/${action}`)
        .set(headers)
        .send({})
        .expect(404);
    }
    await request(app.getHttpServer())
      .post(`/api/v1/staff/apartments/${fixture.apartmentId}/deliver`)
      .set(headers)
      .expect(404);
    await request(app.getHttpServer())
      .post('/api/v1/staff/master-leases')
      .set(headers)
      .send(fixture.payload)
      .expect(400);
  });

  it('到期后可录入新合同，旧合同终止不能清空新合同或释放其房间', async () => {
    const fixture = await recordContract();
    await dataSource.getRepository(MasterLease).update(fixture.id, {
      startDate: today.subtract(1, 'year').toDate(),
      endDate: today.subtract(1, 'day').toDate(),
    });
    await app.get(ExpireMasterLeasesService).expireMasterLeases(today.toDate());
    expect(
      await dataSource
        .getRepository(Apartment)
        .findOneByOrFail({ id: fixture.apartmentId }),
    ).toMatchObject({ status: ApartmentStatus.PENDING });
    await expect(
      app.get(ApartmentsService).assertApartmentRentable(fixture.apartmentId),
    ).rejects.toThrow('拿房合同尚未生效或已到期');
    const successor = await request(app.getHttpServer())
      .post('/api/v1/staff/master-leases')
      .set(headers)
      .send(fixture.payload)
      .expect(201);
    expect(successor.body.data.id).not.toBe(fixture.id);
    expect(
      await dataSource
        .getRepository(MasterLease)
        .findOneByOrFail({ id: fixture.id }),
    ).toMatchObject({ status: MasterLeaseStatus.EXPIRED });
    await expect(
      dataSource.transaction((manager) =>
        app
          .get(ApartmentsService)
          .terminateApartment(fixture.apartmentId, manager, fixture.id),
      ),
    ).rejects.toThrow('公寓已由新合同接管');
    await expect(
      dataSource.transaction((manager) =>
        app
          .get(ApartmentsService)
          .restoreCurrentMasterLease(fixture.apartmentId, fixture.id, manager),
      ),
    ).rejects.toThrow('公寓已由新合同接管');
    expect(
      await dataSource
        .getRepository(Apartment)
        .findOneByOrFail({ id: fixture.apartmentId }),
    ).toMatchObject({
      status: ApartmentStatus.OPERATING,
      currentMasterLeaseId: successor.body.data.id,
    });
  });

  it('合同期内可终止，公寓与房间同步退出经营', async () => {
    const fixture = await recordContract();
    await request(app.getHttpServer())
      .post(`/api/v1/staff/master-leases/${fixture.id}/terminate`)
      .set(headers)
      .send({})
      .expect(201);
    expect(
      await dataSource
        .getRepository(MasterLease)
        .findOneByOrFail({ id: fixture.id }),
    ).toMatchObject({
      status: MasterLeaseStatus.TERMINATED,
      isTerminating: false,
    });
    expect(
      await dataSource
        .getRepository(Apartment)
        .findOneByOrFail({ id: fixture.apartmentId }),
    ).toMatchObject({
      status: ApartmentStatus.CLOSED,
      currentMasterLeaseId: null,
    });
    expect(
      await dataSource
        .getRepository(Room)
        .findOneByOrFail({ apartmentId: fixture.apartmentId }),
    ).toMatchObject({ status: RoomStatus.EXITED });
  });
});
