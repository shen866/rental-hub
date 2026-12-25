import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { businessDateStart, startOfDay } from '../src/common/utils/date.util';
import { BillingEngineService } from '../src/modules/bills';
import { Bill } from '../src/modules/bills/entities/bill.entity';
import { BillCategory } from '../src/modules/bills/entities/receivable.types';
import { Lease, RentCycle } from '../src/modules/leases/entities/lease.entity';
import { ExtraBillsService } from '../src/modules/bills/services/extra-bills.service';
import { businessContext } from '../src/shared/database/business-context';
import { switchToNewApartment, activateApartment, nextPhone } from './helpers';

const roomCounts = new WeakMap<object, number>();

/** 通过业务接口签约并登记首款；默认结清本次签约生成的全部应收。 */
export async function createPaidLease(
  app: INestApplication,
  headers: Record<string, string>,
  options: {
    startDate?: string;
    paymentAmount?: number;
    billingHorizon?: Date;
    currentApartment?: boolean;
    landlordDeposit?: number;
    waterUnitPrice?: number;
    initialWaterReading?: number;
    initialPowerReading?: number;
    roomDepositAmount?: number;
    fees?: { name: string; amount: number }[];
    autoRenew?: boolean;
    rentCycle?: 'MONTHLY' | 'QUARTERLY' | 'YEARLY';
  } = {},
) {
  const db = app.get(DataSource);
  const now = startOfDay(businessDateStart());
  const {
    startDate = now.subtract(10, 'day').format('YYYY-MM-DD'),
    paymentAmount,
    fees = [],
    autoRenew,
  } = options;
  const req = request(app.getHttpServer());
  const context = businessContext.getStore()!;
  const index = roomCounts.get(context) ?? 0;
  roomCounts.set(context, index + 1);
  const apartmentId =
    index || options.currentApartment
      ? context.apartmentId
      : await switchToNewApartment(app, headers);
  if (!index)
    await activateApartment(
      app,
      headers,
      apartmentId,
      now.format('YYYY-MM-DD'),
      options.landlordDeposit,
    );
  const roomNo = String(101 + index * 2);
  const rooms = await req
    .post(`/api/v1/staff/apartments/${apartmentId}/rooms/batch`)
    .set(headers)
    .send({ rooms: [{ roomNo }, { roomNo: String(102 + index * 2) }] })
    .expect(201);
  const [room] = rooms.body.data as { id: string }[];
  const contract = {
    roomId: room.id,
    tenant: { name: '租客', phone: nextPhone() },
    startDate,
    endDate: now.add(1, 'year').format('YYYY-MM-DD'),
    autoRenew,
    rentAmount: 1000,
    rentCycle: RentCycle[options.rentCycle ?? 'MONTHLY'],
    fees,
    waterUnitPrice: options.waterUnitPrice ?? 4,
    powerUnitPrice: 0.8,
    roomDepositAmount: options.roomDepositAmount ?? 1000,
    initialWaterReading: options.initialWaterReading ?? 0,
    initialPowerReading: options.initialPowerReading ?? 0,
  };
  const expectedInitialRent =
    contract.rentCycle === RentCycle.MONTHLY
      ? undefined
      : ((
          await req
            .post('/api/v1/staff/leases/initial-rent')
            .set(headers)
            .send(contract)
            .expect(200)
        ).body.data.rent as number);
  const id = (
    await req
      .post('/api/v1/staff/leases')
      .set(headers)
      .send({ ...contract, expectedInitialRent })
      .expect(201)
  ).body.data.id as string;
  if (options.billingHorizon)
    await app
      .get(BillingEngineService)
      .billUpTo(id, { horizon: options.billingHorizon });
  const amount =
    paymentAmount ??
    (await db.getRepository(Bill).findBy({ leaseId: id })).reduce(
      (sum, bill) => sum + (bill.totalAmount ?? 0),
      0,
    );
  if (paymentAmount !== 0)
    await req
      .post(`/api/v1/staff/leases/${id}/payments`)
      .set(headers)
      .send({
        requestId: randomUUID(),
        amount,
        method: 'CASH',
      })
      .expect(201);
  return {
    req,
    id,
    apartmentId,
    roomNo,
    path: `/api/v1/staff/leases/${id}/charges`,
  };
}

/** 为独立的核销与减免测试准备尚未收款的历史费用。 */
export function createUnpaidFee(
  app: INestApplication,
  leaseId: string,
  name: string,
  amount: number,
) {
  return app.get(DataSource).transaction(async (manager) => {
    const lease = await manager.findOneByOrFail(Lease, { id: leaseId });
    const { bill } = await app
      .get(ExtraBillsService)
      .create(lease, { category: BillCategory.FEE, name, amount }, manager);
    return bill;
  });
}
