import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { businessToday } from '../src/common/utils/date.util';
import { Bill, BillStatus } from '../src/modules/bills/entities/bill.entity';
import { Payment } from '../src/modules/bills/entities/payment.entity';
import { Settlement } from '../src/modules/checkouts/entities/settlement.entity';
import { Lease } from '../src/modules/leases/entities/lease.entity';
import { Room } from '../src/modules/apartments/entities/room.entity';
import { createApartmentPair } from './apartment-pair.fixture';
import { createMember } from './helpers';
import { createPaidLease, createUnpaidFee } from './paid-lease.fixture';

const base = '/api/v1/staff/';
const inspection = {
  finalWaterReading: 0,
  finalPowerReading: 0,
  damageDeduction: 50,
  extraFees: [{ name: '清洁费', amount: 25.25 }],
};

it.each([-50.25, 0, 100.25])(
  '原单部分收款后合并退房，净额 %s，核对现金与撤销',
  async (net) => {
    const { app, a, b, db } = await createApartmentPair();
    try {
      const api = request(app.getHttpServer());
      const { id } = await a.run(() =>
        createPaidLease(app, a.headers, { currentApartment: true }),
      );
      const fee = await a.run(() =>
        createUnpaidFee(app, id, '设备费', net + 1024.75),
      );
      const path = base + 'leases/' + id;
      await api
        .post(path + '/payments')
        .set(a.headers)
        .send({ requestId: randomUUID(), amount: 100, method: 'CASH' })
        .expect(201);
      const plan = path + '/checkout-plan';
      await api
        .post(plan)
        .set(a.headers)
        .send({ terminateDate: businessToday(), terminationReason: 'MUTUAL' })
        .expect(201);
      const balance = await api
        .get(plan + '/balance')
        .set(a.headers)
        .expect(200);
      expect(balance.body.data).toMatchObject({
        unpaidAmount: net + 924.75,
        roomDepositBalance: 1000,
        keyHolding: 0,
        keyDepositBalance: 0,
      });
      await api
        .get(plan + '/balance')
        .set(b.headers)
        .expect(404);
      const quote = () =>
        api
          .post(plan + '/payment-quote')
          .set(a.headers)
          .send(inspection)
          .expect(201);
      const before = await a.run(() =>
        db.getRepository(Bill).findOneByOrFail({ id: fee.id }),
      );
      expect(before.paidAmount).toBe(100);
      const preview = (await quote()).body.data;
      expect(preview).toMatchObject({
        netAmount: net,
        mergedAmount: net + 924.75,
        depositOffsetAmount: 1000 + Math.min(0, net),
      });
      expect(preview.items).toContainEqual({
        name: expect.stringContaining(fee.ref),
        amount: net + 924.75,
      });
      const input = {
        ...inspection,
        expectedNetAmount: net,
        ...(net > 0
          ? { paymentAmount: net, paymentMethod: 'CASH' }
          : net < 0
            ? { refundMethod: 'CASH' }
            : {}),
      };
      const settle = (headers = a.headers) =>
        api
          .post(plan + '/settle')
          .set(headers)
          .send(input);
      await api
        .post(plan + '/settle')
        .set(a.headers)
        .send({ ...input, expectedNetAmount: net + 1 })
        .expect(400);
      if (net) {
        const member = await createMember(app, a.headers, [
          'lease:manage',
          'lease:view',
        ]);
        await settle(member.headers).expect(403);
      }
      await a.run(async () => {
        expect(
          await db.getRepository(Bill).findOneByOrFail({ id: fee.id }),
        ).toEqual(before);
        expect(
          await db.getRepository(Settlement).countBy({ leaseId: id }),
        ).toBe(0);
      });
      const result = (await settle().expect(201)).body.data;
      expect(result).toMatchObject({
        settlementNetAmount: net,
        unpaidPeriodicAmount: 0,
        outstandingAmount: 0,
      });
      await settle().expect(400);
      await a.run(async () => {
        const bills = await db.getRepository(Bill).findBy({ leaseId: id });
        expect(bills.find((bill) => bill.id === fee.id)).toMatchObject({
          status: BillStatus.PAID,
          paidAmount: before.totalAmount,
        });
        expect(
          bills.reduce((sum, bill) => sum + bill.settlementOffsetAmount, 0),
        ).toBeCloseTo(0, 2);
        const payments = await db
          .getRepository(Payment)
          .findBy({ leaseId: id });
        expect(payments.map((p) => p.amount).sort()).toEqual(
          [2000, 100, ...(net ? [net] : [])].sort(),
        );
        const lease = await db.getRepository(Lease).findOneByOrFail({ id });
        expect(lease.occupiesRoom).toBe(false);
        expect(
          (await db.getRepository(Room).findOneByOrFail({ id: lease.roomId }))
            .status,
        ).toBe('VACANT');
        expect(
          (await db.getRepository(Settlement).findOneByOrFail({ leaseId: id }))
            .mergedBills,
        ).toMatchObject([{ billId: fee.id, amount: net + 924.75 }]);
      });
      await b.run(async () =>
        expect(await db.getRepository(Payment).count()).toBe(0),
      );
      await api
        .post(base + 'checkouts/' + result.checkoutId + '/void')
        .set(a.headers)
        .send({ reason: '核对无现金撤销' })
        .expect(net ? 400 : 201);
      if (!net)
        await a.run(async () => {
          expect(
            await db.getRepository(Bill).findOneByOrFail({ id: fee.id }),
          ).toMatchObject({
            status: before.status,
            paidAmount: 100,
            settlementOffsetAmount: 0,
            amountLockedAt: before.amountLockedAt,
          });
          expect(
            (await db.getRepository(Lease).findOneByOrFail({ id }))
              .occupiesRoom,
          ).toBe(true);
        });
    } finally {
      await app.close();
    }
  },
);

it.each([0, 75])(
  '原欠费和尾期水电抵扣多笔应退，只登记一笔退款；并发结算只成功一次，试算后补录 %i 元',
  async (added) => {
    const { app, a, db } = await createApartmentPair();
    try {
      const api = request(app.getHttpServer());
      const { id } = await a.run(() =>
        createPaidLease(app, a.headers, { currentApartment: true }),
      );
      await a.run(() => createUnpaidFee(app, id, '未付杂费', 100));
      const plan = base + 'leases/' + id + '/checkout-plan';
      await api
        .post(plan)
        .set(a.headers)
        .send({ terminateDate: businessToday(), terminationReason: 'LANDLORD' })
        .expect(201);
      const readings = { finalWaterReading: 1, finalPowerReading: 5 };
      const preview = await api
        .post(plan + '/payment-quote')
        .set(a.headers)
        .send(readings)
        .expect(201);
      expect(preview.body.data.netAmount).toBe(-1892);
      const submit = (expectedNetAmount: number) =>
        api
          .post(plan + '/settle')
          .set(a.headers)
          .send({ ...readings, expectedNetAmount, refundMethod: 'CASH' });
      const expected = added ? -1817 : -1892;
      if (added) {
        const extra = await a.run(() =>
          createUnpaidFee(app, id, '补录维修费', 75),
        );
        const state = () =>
          a.run(async () => ({
            lease: await db.getRepository(Lease).findOneByOrFail({ id }),
            bills: await db
              .getRepository(Bill)
              .find({ where: { leaseId: id }, order: { id: 'ASC' } }),
            cash: await db.getRepository(Payment).findBy({ leaseId: id }),
            settlements: await db
              .getRepository(Settlement)
              .countBy({ leaseId: id }),
          }));
        const before = await state();

        await submit(preview.body.data.netAmount).expect(400);
        expect(await state()).toEqual(before);
        const refreshed = await api
          .post(plan + '/payment-quote')
          .set(a.headers)
          .send(readings)
          .expect(201);
        expect(refreshed.body.data.netAmount).toBe(-1817);
        expect(refreshed.body.data.items).toContainEqual({
          name: expect.stringContaining(extra.ref),
          amount: 75,
        });
      }
      const settle = () => submit(expected);
      const results = await Promise.all([settle(), settle()]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 400]);
      await a.run(async () => {
        const payments = await db
          .getRepository(Payment)
          .find({ where: { leaseId: id }, relations: { allocations: true } });
        const refunds = payments.filter((p) => p.amount < 0);
        expect(refunds).toHaveLength(1);
        expect(refunds[0].amount).toBe(expected);
        expect(refunds[0].allocations).toHaveLength(2);
        expect(
          refunds[0].allocations.reduce((sum, p) => sum + p.amount, 0),
        ).toBe(expected);
        expect(
          await db.getRepository(Settlement).countBy({ leaseId: id }),
        ).toBe(1);
      });
    } finally {
      await app.close();
    }
  },
);

it('未收押金且交接无新增费用时，只结清原租金', async () => {
  const { app, a, db } = await createApartmentPair();
  try {
    const api = request(app.getHttpServer());
    const { id } = await a.run(() =>
      createPaidLease(app, a.headers, {
        currentApartment: true,
        paymentAmount: 0,
      }),
    );
    const plan = base + 'leases/' + id + '/checkout-plan';
    await api
      .post(plan)
      .set(a.headers)
      .send({ terminateDate: businessToday(), terminationReason: 'MUTUAL' })
      .expect(201);
    const readings = { finalWaterReading: 0, finalPowerReading: 0 };
    const quote = await api
      .post(plan + '/payment-quote')
      .set(a.headers)
      .send(readings)
      .expect(201);
    expect(quote.body.data).toMatchObject({
      mergedAmount: 1000,
      netAmount: 1000,
      depositOffsetAmount: 0,
    });
    await api
      .post(plan + '/settle')
      .set(a.headers)
      .send({
        ...readings,
        expectedNetAmount: 1000,
        paymentAmount: 1000,
        paymentMethod: 'CASH',
      })
      .expect(201);
    await a.run(async () => {
      const payments = await db.getRepository(Payment).findBy({ leaseId: id });
      expect(payments.map((p) => p.amount)).toEqual([1000]);
      expect(
        (await db.getRepository(Lease).findOneByOrFail({ id })).occupiesRoom,
      ).toBe(false);
    });
  } finally {
    await app.close();
  }
});

it('终表换表和回零须授权，试算回滚，交接单保留衔接依据', async () => {
  const { app, a, b, db } = await createApartmentPair();
  try {
    const api = request(app.getHttpServer());
    const { id } = await a.run(() =>
      createPaidLease(app, a.headers, { currentApartment: true }),
    );
    const plan = base + 'leases/' + id + '/checkout-plan';
    await api
      .post(plan)
      .set(a.headers)
      .send({ terminateDate: businessToday(), terminationReason: 'MUTUAL' })
      .expect(201);
    const member = await createMember(app, a.headers, [
      'lease:manage',
      'lease:view',
      'meter:record',
    ]);
    const input = {
      finalWaterReading: 3,
      waterTransition: {
        kind: 'REPLACEMENT',
        oldFinalValue: 5,
        newInitialValue: 2,
        reason: '换表测试',
      },
      finalPowerReading: 10,
      powerTransition: {
        kind: 'RESET',
        oldFinalValue: 60,
        newInitialValue: 0,
        reason: '回零测试',
      },
      meterNote: '现场复核',
    };
    const quote = plan + '/payment-quote';
    await api.post(quote).set(b.headers).send(input).expect(404);
    await api.post(quote).set(member.headers).send(input).expect(403);
    await api
      .post(plan + '/settle')
      .set(member.headers)
      .send(input)
      .expect(403);
    await api
      .post(quote)
      .set(a.headers)
      .send({
        ...input,
        powerTransition: { ...input.powerTransition, newInitialValue: 1 },
      })
      .expect(400);
    const before = await api
      .get(plan + '/balance')
      .set(a.headers)
      .expect(200);
    expect(before.body.data).toMatchObject({
      water: { unitPrice: 4, previousValue: 0 },
      power: { unitPrice: 0.8, previousValue: 0 },
    });
    const preview = await api
      .post(quote)
      .set(a.headers)
      .send(input)
      .expect(201);
    expect(preview.body.data.netAmount).toBe(-920);
    expect(
      (
        await api
          .get(plan + '/balance')
          .set(a.headers)
          .expect(200)
      ).body.data,
    ).toEqual(before.body.data);
    expect(
      await a.run(() => db.getRepository(Settlement).countBy({ leaseId: id })),
    ).toBe(0);
    const result = await api
      .post(plan + '/settle')
      .set(a.headers)
      .send({ ...input, expectedNetAmount: -920, refundMethod: 'CASH' })
      .expect(201);
    expect(result.body.data).toMatchObject({
      settlementNetAmount: -920,
      utilityAmount: 80,
    });
    const log = await api
      .get(base + 'checkouts')
      .query({ leaseId: id })
      .set(a.headers)
      .expect(200);
    expect(log.body.data.items[0].inspectionNote).toMatch(
      /现场复核.*换表测试.*回零测试/,
    );
  } finally {
    await app.close();
  }
});

it.each([-100, 0, 100])(
  '退房同时核对钥匙、定损和终表，净收付 %i 元',
  async (net) => {
    const { app, a, db } = await createApartmentPair();
    try {
      const { id, req, path } = await a.run(() =>
        createPaidLease(app, a.headers, { currentApartment: true }),
      );
      await req
        .post(path + '/keys')
        .set(a.headers)
        .send({
          quantity: 1,
          amount: 50,
          method: 'CASH',
          requestId: randomUUID(),
        })
        .expect(201);
      const plan = base + 'leases/' + id + '/checkout-plan';
      await req
        .post(plan)
        .set(a.headers)
        .send({ terminateDate: businessToday(), terminationReason: 'MUTUAL' })
        .expect(201);
      // 房租押金 1000、钥匙押金 50，水 2×4、电 15×0.8 共 20。
      const facts = {
        returnedKeyCount: 1,
        keyRefundAmount: 50,
        finalWaterReading: 2,
        finalPowerReading: 15,
        damageDeduction: 1030 + net,
      };
      const quote = await req
        .post(plan + '/payment-quote')
        .set(a.headers)
        .send(facts)
        .expect(201);
      expect(quote.body.data.netAmount).toBe(net);
      const input = {
        ...facts,
        expectedNetAmount: net,
        ...(net > 0
          ? { paymentAmount: net, paymentMethod: 'CASH' }
          : net < 0
            ? { refundMethod: 'CASH' }
            : {}),
      };
      const settle = () =>
        req
          .post(plan + '/settle')
          .set(a.headers)
          .send(input);
      const result = await settle().expect(201);
      expect(result.body.data.settlementNetAmount).toBe(net);
      await settle().expect(400);
      await a.run(async () => {
        const lease = await db.getRepository(Lease).findOneByOrFail({ id });
        expect(lease.occupiesRoom).toBe(false);
        expect(
          (await db.getRepository(Room).findOneByOrFail({ id: lease.roomId }))
            .status,
        ).toBe('VACANT');
        const cash = await db.getRepository(Payment).findBy({ leaseId: id });
        expect(cash.map((p) => p.amount).sort((x, y) => x - y)).toEqual(
          [2000, 50, ...(net ? [net] : [])].sort((x, y) => x - y),
        );
        expect(
          await db.getRepository(Settlement).countBy({ leaseId: id }),
        ).toBe(1);
      });
    } finally {
      await app.close();
    }
  },
);
