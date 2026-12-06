import { NormalizeRentalRelations1797206400000 } from '../src/database/migrations/1797206400000-NormalizeRentalRelations';
import { saveRoleWithPermissions } from '../src/modules/identity/role-permissions';
import { TransferContractDates1797120000001 } from '../src/database/migrations/1797120000001-TransferContractDates';
import { LeaseLifecycleService } from '../src/modules/leases';
import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { businessDateStart, startOfDay } from '../src/common/utils/date.util';
import { Room } from '../src/modules/apartments/entities/room.entity';
import { Bill, BillStatus } from '../src/modules/bills/entities/bill.entity';
import { BillCategory } from '../src/modules/bills/entities/receivable.types';
import { Payment } from '../src/modules/bills/entities/payment.entity';
import { Checkout } from '../src/modules/checkouts/entities/checkout.entity';
import { Settlement } from '../src/modules/checkouts/entities/settlement.entity';
import { User } from '../src/modules/identity/entities/user.entity';
import { Deposit } from '../src/modules/leases/entities/deposit.entity';
import {
  Lease,
  LeaseStatus,
} from '../src/modules/leases/entities/lease.entity';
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

  it('存量待首款租约即使只有已结清的首期单有实收，也禁止作废和释放房间', async () => {
    const f = await createPaidLease(app, headers, { paymentAmount: 1000 });
    const initial = await state(f.id);
    expect(initial.bills.map((bill) => bill.paidAmount).sort()).toEqual([
      0, 1000,
    ]);
    await db
      .getRepository(Lease)
      .update(f.id, { status: LeaseStatus.PENDING_PAYMENT });
    const before = await state(f.id);
    const rejected = await f.req
      .post(`/api/v1/staff/leases/${f.id}/void`)
      .set(headers)
      .expect(400);
    expect(rejected.body.message).toContain('首款核销');
    expect(await state(f.id)).toEqual(before);
  });

  it('催收与账单逾期筛选均只包含昨日以前到期且有确认余额的账单', async () => {
    const f = await createPaidLease(app, headers, { paymentAmount: 1 });
    const bills = db.getRepository(Bill);
    const candidates = await bills.findBy({ leaseId: f.id });
    expect(candidates).toHaveLength(2);
    const [overdue, other] = candidates;
    const yesterday = today.subtract(1, 'day').toDate();
    await bills.update(overdue.id, { dueDate: yesterday });
    for (const change of [
      { dueDate: today.toDate() },
      { dueDate: today.add(1, 'day').toDate() },
      {
        dueDate: yesterday,
        status: BillStatus.PENDING,
        confirmedAmount: 0,
        paidAmount: 0,
      },
    ]) {
      await bills.update(other.id, change);
      const reminders = await f.req
        .get('/api/v1/staff/reminders')
        .set(headers)
        .expect(200);
      expect(
        reminders.body.data.filter(
          (item: { path: string }) =>
            item.path === '/bills/' + overdue.statementId,
        ),
      ).toHaveLength(1);
      const result = await f.req
        .get('/api/v1/staff/bills')
        .query({ leaseId: f.id, overdue: true })
        .set(headers)
        .expect(200);
      expect(
        result.body.data.items.map((item: Bill) => item.id).sort(),
      ).toEqual(
        (change.confirmedAmount === 0
          ? [overdue.id]
          : [overdue.id, other.id]
        ).sort(),
      );
    }
  });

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
    [0, 25],
    [25, 0],
    [50, -25],
  ])(
    '换房退钥匙押金 %i 元时预览与实际收退净额均为 %i 元',
    async (keyRefundAmount, netAmount) => {
      const last = today.date(Math.min(today.date(), 26));
      const first = last.add(1, 'day').subtract(1, 'month');
      const f = await createPaidLease(app, headers, {
        startDate: first.format('YYYY-MM-DD'),
      });
      if (keyRefundAmount > 0)
        await f.req
          .post(f.path + '/keys')
          .set(headers)
          .send({
            quantity: 1,
            amount: keyRefundAmount,
            method: 'CASH',
            requestId: randomUUID(),
          })
          .expect(201);
      const before = await state(f.id);
      const path = `/api/v1/staff/leases/${f.id}/transfer`;
      const prepaidRent = before.bills
        .filter(
          (bill) =>
            bill.category === BillCategory.RENT &&
            startOfDay(bill.periodStart).isAfter(last, 'day'),
        )
        .reduce((sum, bill) => sum + Number(bill.totalAmount), 0);
      const facts = {
        terminateDate: last.format('YYYY-MM-DD'),
        finalWaterReading: 1.25,
        finalPowerReading: 12.5,
        transferFeeAmount: prepaidRent + 5.5,
        extraFees: [{ name: '卫生费', amount: 3.5 }],
        damageDeduction: 1,
        keyRefundAmount,
      };
      const quote = await f.req
        .post(path + '/preview')
        .set(headers)
        .send(facts)
        .expect(200);
      expect(quote.body.data).toEqual({
        netAmount,
        rentAdjustmentAmount: prepaidRent ? -prepaidRent : 0,
        roomDepositDifference: 0,
      });
      expect(await state(f.id)).toEqual(before);
      const target = await db
        .getRepository(Room)
        .findOneByOrFail({ apartmentId: f.apartmentId, roomNo: '102' });
      const data = {
        ...facts,
        returnedKeyCount: keyRefundAmount ? 1 : 0,
        targetRoomId: target.id,
        initialWaterReading: 0,
        initialPowerReading: 0,
        newEndDate: today.add(1, 'year').format('YYYY-MM-DD'),
        ...(netAmount > 0
          ? { paymentAmount: netAmount, paymentMethod: 'CASH' }
          : netAmount < 0
            ? { refundMethod: 'CASH' }
            : {}),
      };
      const changed = await f.req
        .post(path)
        .set(headers)
        .send({ ...data, expectedNetAmount: netAmount + 1 })
        .expect(400);
      expect(changed.body.message).toContain('结算金额已变化');
      expect((await state(f.id)).cash).toEqual(before.cash);
      expect((await state(f.id)).checkouts).toEqual(before.checkouts);
      const settled = await f.req
        .post(path)
        .set(headers)
        .send({ ...data, expectedNetAmount: netAmount })
        .expect(201);
      expect(settled.body.data.checkout.settlementNetAmount).toBe(netAmount);
    },
  );

  it('周期中途预约换房，交接前锁住两间房，到日自动退旧入新，重复执行不再出账', async () => {
    const f = await createPaidLease(app, headers);
    const before = await state(f.id);
    const rooms = db.getRepository(Room);
    const target = await rooms.findOneByOrFail({
      apartmentId: f.apartmentId,
      roomNo: '102',
    });
    const handover = today.add(4, 'day');
    const last = handover.subtract(1, 'day');
    const response = await f.req
      .post(`/api/v1/staff/leases/${f.id}/transfer`)
      .set(headers)
      .send({
        targetRoomId: target.id,
        terminateDate: last.format('YYYY-MM-DD'),
        newEndDate: today.add(1, 'year').format('YYYY-MM-DD'),
        finalWaterReading: 0,
        finalPowerReading: 0,
        initialWaterReading: 0,
        initialPowerReading: 0,
      })
      .expect(201);
    const newId = response.body.data.renewal.leaseId as string;
    const next = await state(newId);
    expect(next.lease.startDate).toBe(handover.format('YYYY-MM-DD'));
    const lifecycle = app.get(LeaseLifecycleService);
    await lifecycle.completeDueHandovers(last.toDate());
    expect(await rooms.findOneByOrFail({ id: before.room.id })).toMatchObject({
      status: 'PENDING_MOVE_OUT',
      handoverOn: handover.format('YYYY-MM-DD'),
    });
    expect(await rooms.findOneByOrFail({ id: target.id })).toMatchObject({
      status: 'PENDING_MOVE_IN',
      handoverOn: handover.format('YYYY-MM-DD'),
    });
    expect((await state(f.id)).lease).toMatchObject({
      status: 'TRANSFER_OUT_EARLY',
      endDate: last.format('YYYY-MM-DD'),
      terminatedAt: null,
    });
    expect(next.lease).toMatchObject({
      status: 'PENDING_START',
      transferFromLeaseId: f.id,
    });
    // 在真实旧版表结构上重放升级，合同照交接计划恢复，结算数据不变。
    const migration = new TransferContractDates1797120000001();
    await db.transaction(async (manager) => {
      const normalized = new NormalizeRentalRelations1797206400000();
      await normalized.down(manager.queryRunner!);
      await migration.down(manager.queryRunner!);
      await migration.up(manager.queryRunner!);
      await normalized.up(manager.queryRunner!);
    });
    expect(await state(newId)).toEqual(next);
    expect((await state(f.id)).lease.status).toBe('TRANSFER_OUT_EARLY');
    for (const [id, status] of [
      [f.id, 'TRANSFER_OUT'],
      [newId, 'PENDING_START'],
    ]) {
      const detail = await f.req
        .get('/api/v1/staff/leases/' + id)
        .set(headers)
        .expect(200);
      expect(detail.body.data.status).toBe(status);
    }
    const available = await f.req
      .get('/api/v1/staff/rooms/options')
      .set(headers)
      .query({ status: 'VACANT', apartmentId: f.apartmentId })
      .expect(200);
    expect(available.body.data.items).toEqual([]);
    await lifecycle.completeDueHandovers(handover.toDate());
    await lifecycle.completeDueHandovers(handover.add(1, 'day').toDate());
    expect(await rooms.findOneByOrFail({ id: before.room.id })).toMatchObject({
      status: 'VACANT',
      handoverOn: null,
    });
    expect(await rooms.findOneByOrFail({ id: target.id })).toMatchObject({
      status: 'OCCUPIED',
      handoverOn: null,
    });
    expect((await state(f.id)).lease).toMatchObject({
      status: 'TERMINATED_EARLY',
      terminatedAt: new Date(handover.format('YYYY-MM-DD') + 'T00:00:00+08:00'),
    });
    expect((await state(newId)).lease.status).toBe('ACTIVE');
    expect((await state(newId)).bills).toEqual(next.bills);
  });

  it.each([0, 600, 2500])(
    '换房新押金约定 %i：差额并入换房收退，新房不重复出押金账单',
    async (requested) => {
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
      const preview = await f.req
        .post(`/api/v1/staff/leases/${f.id}/transfer/preview`)
        .set(headers)
        .send({
          terminateDate: last.format('YYYY-MM-DD'),
          finalWaterReading: 0,
          finalPowerReading: 0,
          roomDepositAmount: requested,
        })
        .expect(200);
      const { netAmount, roomDepositDifference } = preview.body.data;
      expect(roomDepositDifference).toBe(requested - 1000);
      expect(await state(f.id)).toEqual(old);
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
            initialWaterReading: 0,
            initialPowerReading: 0,
            roomDepositAmount: requested,
            expectedNetAmount: netAmount,
            ...(netAmount > 0
              ? { paymentMethod: 'CASH', paymentAmount: netAmount }
              : {}),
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
      const pending = !last.isBefore(today, 'day');
      expect(previous.room.status).toBe(
        pending ? 'PENDING_MOVE_OUT' : 'VACANT',
      );
      expect(previous.lease.status).toBe(
        pending ? 'TRANSFER_OUT_EARLY' : 'TERMINATED_EARLY',
      );
      expect(previous.deposits).toEqual([
        expect.objectContaining({
          paidAmount: 1000,
          deductedAmount: Math.min(requested, 1000),
          refundedAmount: Math.max(0, 1000 - requested),
        }),
      ]);
      expect(next.room).toMatchObject({
        id: target.id,
        status: pending ? 'PENDING_MOVE_IN' : 'OCCUPIED',
      });
      expect(next.deposits).toEqual(
        requested
          ? [
              expect.objectContaining({
                amount: requested,
                paidAmount: requested,
              }),
            ]
          : [],
      );
      expect(next.lease).toMatchObject({
        status: pending ? 'PENDING_START' : 'ACTIVE',
        depositAmount: requested,
        autoRenew: false,
      });
      expect(
        next.bills
          .filter((bill) => bill.category === BillCategory.DEPOSIT)
          .map((bill) => bill.totalAmount),
      ).toEqual([]);
      expect(result.body.data.checkout.settlementNetAmount).toBe(netAmount);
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
    const ledger = await f.req
      .get('/api/v1/staff/ledger/apartments/' + f.apartmentId)
      .set(headers)
      .query({ period: date.slice(0, 7) })
      .expect(200);
    expect(ledger.body.data).toMatchObject({
      received: 0,
      remaining: 1000,
      billProgress: { receivable: 1000, received: 0 },
    });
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

  it('仅有租约管理权限时拒绝退租补收并回滚；显式清空验收字段后按复核结果结算', async () => {
    const f = await createPaidLease(app, headers);
    const plan = `/api/v1/staff/leases/${f.id}/checkout-plan`;
    const member = await createUser(app);
    const role = await db.transaction((manager) =>
      saveRoleWithPermissions(manager, {
        code: 'checkout_inspector',
        name: '现场验收',
        permissions: ['lease:manage'],
      }),
    );
    await db.getRepository(User).update(member.userId, { roleId: role.id });
    await f.req
      .post(plan)
      .set(headers)
      .send({ terminateDate: date, terminationReason: 'MUTUAL' })
      .expect(201);
    const pending = await state(f.id);
    await f.req
      .post(plan + '/settle')
      .set(member.headers)
      .send({
        damageDeduction: 1100,
        finalWaterReading: 0,
        finalPowerReading: 0,
        paymentAmount: 100,
        paymentMethod: 'CASH',
      })
      .expect(403);
    expect(await state(f.id)).toEqual(pending);
    await f.req
      .post(plan + '/settle')
      .set(headers)
      .send({
        damageDeduction: null,
        inspectionNote: null,
        finalWaterReading: null,
        finalPowerReading: 0,
        refundMethod: 'CASH',
      })
      .expect(201);
    const settled = await state(f.id);
    expect(settled.checkouts).toEqual([
      expect.objectContaining({
        damageDeduction: 0,
        inspectionNote: null,
        finalWaterReading: null,
        finalPowerReading: 0,
      }),
    ]);
    expect(settled.settlements[0].settlementNetAmount).toBe(-1000);
  });

  it.each([0, 1000])(
    '退房结算含 %i 元定损，验证无净收付时可以作废',
    async (damageDeduction) => {
      const f = await createPaidLease(app, headers);
      const before = await state(f.id);
      const checkoutPlan = `/api/v1/staff/leases/${f.id}/checkout-plan`;
      await f.req
        .post(checkoutPlan)
        .set(headers)
        .send({ terminateDate: date, terminationReason: 'MUTUAL' })
        .expect(201);
      const operator = await createUser(app, 'operator');
      const inspection = {
        finalWaterReading: 0,
        finalPowerReading: 0,
        damageDeduction,
        inspectionNote: '现场验收',
      };
      if (damageDeduction === 0) {
        await f.req
          .post(checkoutPlan + '/settle')
          .set(operator.headers)
          .send({ ...inspection, refundMethod: 'CASH' })
          .expect(403);
        const pending = await state(f.id);
        expect(pending.cash).toEqual(before.cash);
        expect(pending.room.status).toBe('PENDING_MOVE_OUT');
        expect(
          pending.lease.checkoutPlan?.inspection?.inspectionNote,
        ).toBeUndefined();
      }
      const result = await f.req
        .post(checkoutPlan + '/settle')
        .set(damageDeduction === 0 ? headers : operator.headers)
        .send({ ...inspection, refundMethod: 'CASH' })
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
      } else {
        await cancel().expect(201);
        const restored = await state(f.id);
        expect(restored.lease.status).toBe('ACTIVE');
        expect(restored.room.status).toBe('OCCUPIED');
        expect(restored.cash).toEqual(before.cash);
        expect(restored.deposits[0].refundedAmount).toBe(0);
        expect(restored.settlements[0].status).toBe('VOID');
      }
    },
  );
});
