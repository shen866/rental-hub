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
import { createTestApp, createUser, nextPhone } from './helpers';

describe('拿房合同三状态与公寓使用权 (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let headers: Record<string, string>;
  const today = startOfDay(businessDateStart());

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    headers = (await createUser(app, 'owner')).headers;
  });

  afterAll(async () => {
    await app.close();
  });

  /** 建立未经营公寓，直接录入线下已签合同。 */
  async function recordContract(depositAmount = 0) {
    const req = request(app.getHttpServer());
    const landlord = await req
      .post('/api/v1/staff/landlords')
      .set(headers)
      .send({ name: '合同状态测试房东', phone: nextPhone() })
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
      depositAmount,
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

  it('房东押金应付与实付归入押金台账，经营收付不计押金', async () => {
    const { id, apartmentId } = await recordContract(1000);
    const req = request(app.getHttpServer());
    const result = await req
      .get('/api/v1/staff/expenses')
      .query({ masterLeaseId: id, source: 'DEPOSIT' })
      .set(headers)
      .expect(200);
    const deposit = result.body.data.items[0];
    const period = deposit.dueDate.slice(0, 7);
    const detail = () =>
      req
        .get('/api/v1/staff/ledger/apartments/' + apartmentId)
        .query({ period })
        .set(headers)
        .expect(200);
    const before = (await detail()).body.data;
    expect(before.billProgress.payable).toBe(
      before.payable - before.expectedPayable,
    );
    expect(before.billProgress.paid).toBe(0);
    const payment = await req
      .post('/api/v1/staff/expenses/' + deposit.id + '/pay')
      .set(headers)
      .send({ requestId: randomUUID(), method: 'CASH', amount: 600 })
      .expect(201);
    expect((await detail()).body.data).toMatchObject({
      grossProfit: before.grossProfit,
      paid: 0,
      landlordDepositNet: before.landlordDepositNet + 600,
      billProgress: { paid: 0, payable: before.billProgress.payable },
    });
    await req
      .post('/api/v1/staff/disbursements/' + payment.body.data.id + '/reverse')
      .set(headers)
      .send({ note: '撤销房东押金付款' })
      .expect(201);
    expect((await detail()).body.data).toMatchObject({
      paid: 0,
      landlordDepositNet: before.landlordDepositNet,
      billProgress: before.billProgress,
    });
  });

  it('公寓水费走手工应付，付款记录归入水电汇总', async () => {
    const { apartmentId, id } = await recordContract();
    const req = request(app.getHttpServer());
    await req
      .post('/api/v1/staff/utility-statements/contract/' + id)
      .set(headers)
      .expect(404);
    await req.post('/api/v1/staff/expenses/generate').set(headers).expect(404);
    const created = await req
      .post('/api/v1/staff/expenses/manual')
      .set(headers)
      .send({
        apartmentId,
        expenseCategory: '水费',
        expenseType: '水电费用',
        amount: 68.03,
        occurredDate: today.format('YYYY-MM-DD'),
        paid: false,
      })
      .expect(201);
    expect(created.body.data).toMatchObject({
      apartmentId,
      masterLeaseId: null,
      source: 'MANUAL',
      totalAmount: 68.03,
      status: 'UNPAID',
    });
    await req
      .post('/api/v1/staff/expenses/' + created.body.data.id + '/pay')
      .set(headers)
      .send({
        requestId: randomUUID(),
        amount: 68.03,
        method: 'BANK_TRANSFER',
        paidAt: today.toISOString(),
      })
      .expect(201);
    const summary = await req
      .get('/api/v1/staff/expenses/summary')
      .query({ apartmentId, period: today.format('YYYY-MM') })
      .set(headers)
      .expect(200);
    expect(summary.body.data).toMatchObject({
      utility: { paid: '68.03' },
      other: { paid: '0.00' },
    });
  });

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
