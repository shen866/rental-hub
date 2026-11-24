import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { businessDateStart, startOfDay } from '../src/common/utils/date.util';
import { Room } from '../src/modules/apartments/entities/room.entity';
import { Tenant } from '../src/modules/tenants/entities/tenant.entity';
import { Bill } from '../src/modules/bills/entities/bill.entity';
import { activateApartment, nextPhone } from './helpers';

/** 通过业务接口签约并登记首款；默认结清本次签约生成的全部应收。 */
export async function createPaidLease(
  app: INestApplication,
  headers: Record<string, string>,
  options: {
    startDate?: string;
    legacyAmount?: number;
    paymentAmount?: number;
    fees?: { name: string; amount: number }[];
    autoRenew?: boolean;
  } = {},
) {
  const db = app.get(DataSource);
  const now = startOfDay(businessDateStart());
  const {
    startDate = now.subtract(10, 'day').format('YYYY-MM-DD'),
    legacyAmount = 0,
    paymentAmount,
    fees = [],
    autoRenew,
  } = options;
  const req = request(app.getHttpServer());
  const apartment = await req
    .post('/api/v1/staff/apartments')
    .set(headers)
    .send({ name: `费用-${randomUUID()}`, address: '测试' })
    .expect(201);
  const apartmentId = apartment.body.data.id as string;
  await activateApartment(app, headers, apartmentId);
  await req
    .post(`/api/v1/staff/apartments/${apartmentId}/rooms/batch`)
    .set(headers)
    .send({ rooms: [{ roomNo: '101' }, { roomNo: '102' }] })
    .expect(201);
  const room = await db
    .getRepository(Room)
    .findOneByOrFail({ apartmentId, roomNo: '101' });
  const tenant = await db
    .getRepository(Tenant)
    .save({ name: '租客', phone: nextPhone() });
  const signed = await req
    .post('/api/v1/staff/leases')
    .set(headers)
    .send({
      roomId: room.id,
      tenantId: tenant.id,
      startDate,
      endDate: now.add(1, 'year').format('YYYY-MM-DD'),
      autoRenew,
      rentAmount: 1000,
      rentCycle: 'MONTHLY',
      fees,
      waterUnitPrice: 4,
      powerUnitPrice: 0.8,
      roomDepositAmount: 1000,
      keyDepositAmount: legacyAmount,
      initialWaterReading: 0,
      initialPowerReading: 0,
    })
    .expect(201);
  const id = signed.body.data.id as string;
  const initialBills = await db.getRepository(Bill).findBy({ leaseId: id });
  await req
    .post(`/api/v1/staff/leases/${id}/payments`)
    .set(headers)
    .send({
      requestId: randomUUID(),
      amount:
        paymentAmount ??
        initialBills.reduce((sum, bill) => sum + bill.totalAmount, 0),
      method: 'CASH',
    })
    .expect(201);
  return {
    req,
    id,
    apartmentId,
    path: `/api/v1/staff/leases/${id}/charges`,
  };
}
