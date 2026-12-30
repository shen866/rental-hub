import request from 'supertest';
import { businessToday, startOfDay } from '../src/common/utils/date.util';
import { Bill, BillStatus } from '../src/modules/bills/entities/bill.entity';
import { Payment } from '../src/modules/bills/entities/payment.entity';
import { Lease } from '../src/modules/leases/entities/lease.entity';
import { Room } from '../src/modules/apartments/entities/room.entity';
import { createApartmentPair } from './apartment-pair.fixture';
import { createMember } from './helpers';
import { createPaidLease, createUnpaidFee } from './paid-lease.fixture';

it.each([1350, 200])(
  '逾期换房，原房押金抵扣后按实际日转入新房，月租 %i',
  async (rentAmount) => {
    const { app, a, b, db } = await createApartmentPair();
    try {
      const api = request(app.getHttpServer());
      const { id } = await a.run(() =>
        createPaidLease(app, a.headers, { currentApartment: true }),
      );
      const fee = await a.run(() => createUnpaidFee(app, id, '设备费', 150.25));
      const target = await a.run(() =>
        db.getRepository(Room).findOneByOrFail({ roomNo: '102' }),
      );
      const path = '/api/v1/staff/leases/' + id;
      const today = businessToday();
      const plan = {
        targetRoomId: target.id,
        handoverDate: today,
        initialWaterReading: 8.5,
        initialPowerReading: 15,
        planNote: '核对表底',
      };
      await api
        .post(path + '/transfer-plan')
        .set(a.headers)
        .send(plan)
        .expect(201);
      await a.run(async () => {
        await db.query(
          'UPDATE lease_transfer_plans SET "handoverDate"=$1 WHERE "leaseId"=$2',
          [startOfDay(today).subtract(2, 'day').format('YYYY-MM-DD'), id],
        );
      });
      const detail = await api.get(path).set(a.headers).expect(200);
      expect(detail.body.data).toMatchObject({
        plannedWaterReading: 8.5,
        plannedPowerReading: 15,
        planNote: plan.planNote,
      });
      const prepare = path + '/transfer/prepare';
      await api.post(prepare).set(b.headers).expect(404);
      expect(
        (await api.post(prepare).set(a.headers).expect(201)).body.data,
      ).toMatchObject({
        handoverDate: today,
        unpaidAmount: 150.25,
        roomDepositBalance: 1000,
      });
      const terms = {
        ...plan,
        fees: [],
        collectFirst: true,
        finalWaterReading: 2,
        finalPowerReading: 5,
        roomDepositAmount: 849.75,
        depositOffsetAmount: 150.25,
        rentAmount,
        newEndDate: detail.body.data.endDate.slice(0, 10),
      };
      const preview = path + '/transfer/preview';
      await api
        .post(preview)
        .set(a.headers)
        .send({ ...terms, handoverDate: detail.body.data.plannedTransferDate })
        .expect(400);
      await api
        .post(preview)
        .set(a.headers)
        .send({ ...terms, depositOffsetAmount: 0 })
        .expect(400);
      const quote = (
        await api.post(preview).set(a.headers).send(terms).expect(200)
      ).body.data;
      expect(quote).toMatchObject({
        waterAmount: 8,
        powerAmount: 4,
        firstAmount: rentAmount,
        roomDepositDifference: -150.25,
        depositOffsetAmount: 150.25,
        carriedDepositAmount: 849.75,
      });
      const net = quote.netAmount as number;
      expect(net).toBeCloseTo(
        rentAmount + 12 + Number(quote.rentAdjustmentAmount),
      );
      const input = {
        ...terms,
        expectedNetAmount: net,
        ...(net > 0
          ? { paymentAmount: net, paymentMethod: 'CASH' }
          : { refundMethod: 'CASH' }),
      };
      const member = await createMember(app, a.headers, [
        'lease:manage',
        'lease:view',
      ]);
      const submit = path + '/transfer';
      await api.post(submit).set(member.headers).send(input).expect(403);
      await api
        .post(submit)
        .set(a.headers)
        .send({ ...input, depositOffsetAmount: 151 })
        .expect(400);
      await a.run(async () =>
        expect(
          (await db.getRepository(Bill).findOneByOrFail({ id: fee.id }))
            .paidAmount,
        ).toBe(0),
      );
      const result = await api
        .post(submit)
        .set(a.headers)
        .send(input)
        .expect(201);
      await api.post(submit).set(a.headers).send(input).expect(400);
      await a.run(async () => {
        const next = await db
          .getRepository(Lease)
          .findOneByOrFail({ id: result.body.data.renewal.leaseId });
        expect(next).toMatchObject({
          depositAmount: 849.75,
          occupiesRoom: true,
          transferFromLeaseId: id,
          roomId: target.id,
        });
        expect(startOfDay(next.startDate).format('YYYY-MM-DD')).toBe(today);
        expect(
          await db.getRepository(Bill).findOneByOrFail({ id: fee.id }),
        ).toMatchObject({
          status: BillStatus.PAID,
          settlementOffsetAmount: 150.25,
        });
        expect(
          (await db.getRepository(Payment).find()).map((p) => p.amount).sort(),
        ).toEqual([2000, net].sort());
        expect(
          (await db.getRepository(Room).findOneByOrFail({ roomNo: '101' }))
            .status,
        ).toBe('VACANT');
        expect(
          (await db.getRepository(Room).findOneByOrFail({ roomNo: '102' }))
            .status,
        ).toBe('OCCUPIED');
      });
    } finally {
      await app.close();
    }
  },
);
