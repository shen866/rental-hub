import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { businessDateStart, startOfDay } from '../src/common/utils/date.util';
import { Room } from '../src/modules/apartments/entities/room.entity';
import { Bill } from '../src/modules/bills/entities/bill.entity';
import { BillCategory } from '../src/modules/bills/entities/receivable.types';
import { Payment } from '../src/modules/bills/entities/payment.entity';
import { Checkout } from '../src/modules/checkouts/entities/checkout.entity';
import { Settlement } from '../src/modules/checkouts/entities/settlement.entity';
import { Deposit } from '../src/modules/leases/entities/deposit.entity';
import { Lease } from '../src/modules/leases/entities/lease.entity';
import { LeaseAmendment } from '../src/modules/leases/entities/lease-amendment.entity';
import { createTestApp, createUser } from './helpers';
import { createPaidLease } from './paid-lease.fixture';

describe('租约变更和资金回退', () => {
  let app: INestApplication;
  let db: DataSource;
  let headers: Record<string, string>;
  const today = startOfDay(businessDateStart());
  const date = today.format('YYYY-MM-DD');

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
    headers = (await createUser(app, 'owner')).headers;
  });
  afterAll(() => app.close());

  /** 从库中读取合同、房态和资金事实，以稳定顺序逐项核对回滚和重放。 */
  async function state(leaseId: string) {
    const lease = await db
      .getRepository(Lease)
      .findOneByOrFail({ id: leaseId });
    const where = { leaseId };
    const order = { id: 'ASC' } as const;
    return {
      lease,
      room: await db.getRepository(Room).findOneByOrFail({ id: lease.roomId }),
      amendments: await db.getRepository(LeaseAmendment).find({ where, order }),
      bills: await db.getRepository(Bill).find({
        where,
        relations: { allocations: true },
        order: { ...order, allocations: order },
      }),
      deposits: await db.getRepository(Deposit).find({
        where,
        relations: { transactions: true },
        order: { ...order, transactions: order },
      }),
      cash: await db.getRepository(Payment).find({ where, order }),
      checkouts: await db.getRepository(Checkout).find({ where, order }),
      settlements: await db.getRepository(Settlement).find({ where, order }),
    };
  }

  it('原房续租拒绝改押金，并发续同一到期日只改一次，沿用到期选择和历史资金', async () => {
    const f = await createPaidLease(app, headers, { autoRenew: false });
    const before = await state(f.id);
    const renew = (terms: object) =>
      f.req
        .post(`/api/v1/staff/leases/${f.id}/renew`)
        .set(headers)
        .send({ endDate: today.add(2, 'year').format('YYYY-MM-DD'), ...terms });
    await renew({ roomDepositAmount: 800 }).expect(400);
    expect(await state(f.id)).toEqual(before);
    const results = await Promise.all([renew({}), renew({})]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 400]);
    const after = await state(f.id);
    expect(after.amendments).toHaveLength(1);
    expect(after.lease).toMatchObject({
      id: f.id,
      ref: before.lease.ref,
      autoRenew: false,
      signedEndDate: before.lease.signedEndDate,
    });
    expect(after).toMatchObject({
      room: before.room,
      bills: before.bills,
      deposits: before.deposits,
      cash: before.cash,
    });
  });

  it.each([
    [600, 1000, 0],
    [1500, 1500, 500],
  ])(
    '换房新押金约定 %i：失败回滚，成功只转一次并按差额出账',
    async (requested, targetAmount, difference) => {
      // 选最近且次日在各月都存在的周期边界，避免跨二月时倒推起租日漂移。
      const last = today.date(Math.min(today.date(), 26));
      const first = last.add(1, 'day').subtract(1, 'month');
      const f = await createPaidLease(app, headers, {
        startDate: first.format('YYYY-MM-DD'),
        autoRenew: false,
      });
      const old = await state(f.id);
      const target = await db
        .getRepository(Room)
        .findOneByOrFail({ apartmentId: f.apartmentId, roomNo: '102' });
      const transfer = (newEndDate: string) =>
        f.req
          .post(`/api/v1/staff/leases/${f.id}/transfer`)
          .set(headers)
          .send({
            targetRoomId: target.id,
            terminateDate: last.format('YYYY-MM-DD'),
            newEndDate,
            terminationReason: 'MUTUAL',
            finalWaterReading: 0,
            finalPowerReading: 0,
            roomDepositAmount: requested,
            refundMethod: 'CASH',
          });
      await transfer(last.format('YYYY-MM-DD')).expect(400);
      expect(await state(f.id)).toEqual(old);
      expect(
        await db.getRepository(Room).findOneByOrFail({ id: target.id }),
      ).toEqual(target);
      expect(await db.getRepository(Lease).countBy({ roomId: target.id })).toBe(
        0,
      );
      const end = today.add(1, 'year').format('YYYY-MM-DD');
      const result = await transfer(end).expect(201);
      const newId = result.body.data.renewal.leaseId as string;
      const previous = await state(f.id);
      const next = await state(newId);
      expect(previous.room.status).toBe('VACANT');
      expect(previous.lease.status).toBe('TERMINATED_EARLY');
      expect(previous.deposits).toEqual([
        expect.objectContaining({
          paidAmount: 1000,
          deductedAmount: 1000,
          refundedAmount: 0,
        }),
      ]);
      expect(next.room).toMatchObject({ id: target.id, status: 'OCCUPIED' });
      expect(next.deposits).toEqual([
        expect.objectContaining({ amount: targetAmount, paidAmount: 1000 }),
      ]);
      expect(next.lease).toMatchObject({
        status: 'ACTIVE',
        depositAmount: targetAmount,
        autoRenew: false,
      });
      expect(
        next.bills
          .filter((bill) => bill.category === BillCategory.DEPOSIT)
          .map((bill) => bill.totalAmount),
      ).toEqual(difference ? [difference] : []);
      expect(next.cash).toHaveLength(0);
      await transfer(end).expect(400);
      expect(await state(f.id)).toEqual(previous);
      expect(await state(newId)).toEqual(next);
    },
  );

  it('冲正跨房租和押金的多付收款，重复提交只产生一笔红冲，房间保持占用', async () => {
    const f = await createPaidLease(app, headers, {
      startDate: date,
      paymentAmount: 2100,
    });
    const before = await state(f.id);
    const original = before.cash[0];
    expect(original).toMatchObject({ amount: 2100, unallocatedAmount: 100 });
    const reverse = () =>
      f.req
        .post(`/api/v1/staff/payments/${original.id}/reverse`)
        .set(headers)
        .send({ note: '重复登记' });
    const results = await Promise.all([reverse(), reverse()]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 400]);
    const after = await state(f.id);
    expect(after.room).toEqual(before.room);
    expect(after.lease.status).toBe('ACTIVE');
    expect(after.cash).toHaveLength(2);
    expect(after.cash).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: original.id,
          amount: 2100,
          reversedAt: expect.any(Date),
        }),
        expect.objectContaining({
          reversalOfId: original.id,
          amount: -2100,
          unallocatedAmount: -100,
        }),
      ]),
    );
    expect(after.bills).toHaveLength(2);
    for (const bill of after.bills) {
      expect(bill).toMatchObject({
        status: 'UNPAID',
        paidAmount: 0,
        totalAmount: 1000,
      });
      expect(
        bill.allocations.map((a) => a.amount).sort((a, b) => a - b),
      ).toEqual([-1000, 1000]);
    }
    expect(after.deposits).toEqual([
      expect.objectContaining({
        paidAmount: 0,
        refundedAmount: 0,
        deductedAmount: 0,
      }),
    ]);
  });

  it.each([0, 1000])(
    '退房结算含 %i 元定损，核对作废或拒绝后的房态和资金',
    async (damageDeduction) => {
      const f = await createPaidLease(app, headers);
      const before = await state(f.id);
      const started = await f.req
        .post(`/api/v1/staff/leases/${f.id}/terminate`)
        .set(headers)
        .send({ terminateDate: date, terminationReason: 'MUTUAL' })
        .expect(201);
      const result = await f.req
        .post(
          `/api/v1/staff/checkouts/${String(started.body.data.checkoutId)}/settle`,
        )
        .set(headers)
        .send({
          finalWaterReading: 0,
          finalPowerReading: 0,
          damageDeduction,
          refundMethod: 'CASH',
        })
        .expect(201);
      const settled = await state(f.id);
      expect(settled.room.status).toBe('VACANT');
      expect(settled.deposits[0].refundedAmount).toBe(1000);
      const original = before.cash[0];
      await f.req
        .post(`/api/v1/staff/payments/${original.id}/reverse`)
        .set(headers)
        .send({ note: '押金已处置' })
        .expect(400);
      expect(await state(f.id)).toEqual(settled);
      const cancel = () =>
        f.req
          .post(`/api/v1/staff/checkouts/${result.body.data.checkoutId}/void`)
          .set(headers)
          .send({ reason: '退房日期登记错误' });
      if (damageDeduction === 0) {
        await cancel().expect(400);
        expect(await state(f.id)).toEqual(settled);
        return;
      }
      await cancel().expect(201);
      const restored = await state(f.id);
      expect(restored.lease.status).toBe('ACTIVE');
      expect(restored.room.status).toBe('OCCUPIED');
      expect(restored.cash).toEqual(before.cash);
      expect(restored.deposits[0]).toMatchObject({
        id: before.deposits[0].id,
        paidAmount: 1000,
        refundedAmount: 0,
        deductedAmount: 0,
      });
      expect(restored.settlements[0].status).toBe('VOID');
      expect(restored.checkouts[0].status).toBe('VOID');
      const settlementIds = result.body.data.settlementBillIds as string[];
      expect(settlementIds.length).toBeGreaterThan(0);
      for (const id of settlementIds)
        expect(restored.bills.find((b) => b.id === id)).toMatchObject({
          status: 'VOID',
          paidAmount: 0,
          settlementOffsetAmount: 0,
        });
      await cancel().expect(400);
      expect(await state(f.id)).toEqual(restored);
    },
  );
});
