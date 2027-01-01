import { createTestApp, createUser, enterFixture } from './helpers';
import { ConflictException } from '@nestjs/common';
import { SignTransferLeaseService } from '../src/modules/accounting/tenant/sign-transfer-lease.service';
import { Settlement } from '../src/modules/checkouts/entities/settlement.entity';
import { Checkout } from '../src/modules/inspections/entities/checkout.entity';
import { migrationDatabase } from './postgres.setup';
import { Room } from '../src/modules/apartments/entities/room.entity';
import { LeaseCorrections1796860800000 } from '../src/database/migrations/1796860800000-LeaseCorrections';
import { INestApplication } from '@nestjs/common';
import { BillingEngineService } from '../src/modules/bills';
import { DataSource } from 'typeorm';
import { createPaidLease } from './paid-lease.fixture';
import { Bill, BillStatus } from '../src/modules/bills/entities/bill.entity';
import { Lease } from '../src/modules/leases/entities/lease.entity';
import { Payment } from '../src/modules/bills/entities/payment.entity';
import { businessDateStart, startOfDay } from '../src/common/utils/date.util';
import { Deposit } from '../src/modules/deposit-accounts/entities/deposit.entity';
import { randomUUID } from 'node:crypto';
describe('未履约编辑和合同变更', () => {
  let app: INestApplication, db: DataSource, headers: Record<string, string>;
  const today = startOfDay(businessDateStart());
  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
    headers = (await createUser(app, 'owner')).headers;
  });
  afterAll(() => app.close());

  function fixture() {
    return createPaidLease(app, headers, {
      startDate: today.format('YYYY-MM-DD'),
    });
  }

  it('已履约租约不允许编辑，旧的历史更正接口已移除', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const path = '/api/v1/staff/leases/' + f.id;
    const lease = (await f.req.get(path).set(headers).expect(200)).body.data;
    expect(lease.canEdit).toBe(false);
    await f.req
      .patch(path + '/before-move-in')
      .set(headers)
      .send({
        ...lease,
        startDate: today.add(3, 'day').format('YYYY-MM-DD'),
        endDate: today.add(6, 'month').format('YYYY-MM-DD'),
        note: '',
        revision: lease.updatedAt,
      })
      .expect(409);
    await f.req
      .post(path + '/corrections')
      .set(headers)
      .send({})
      .expect(404);
  });
  it('待入住可编辑，重出未收首期，收款后拒绝原表单', async () => {
    enterFixture(app, headers);
    const f = await createPaidLease(app, headers, {
      startDate: today.add(1, 'day').format('YYYY-MM-DD'),
      paymentAmount: 0,
      billingHorizon: today.add(1, 'day').toDate(),
    });
    const path = '/api/v1/staff/leases/' + f.id;
    const get = async () =>
      (await f.req.get(path).set(headers).expect(200)).body.data;
    const lease = await get();
    expect(lease.canEdit).toBe(true);
    const input = {
      ...lease,
      revision: lease.updatedAt,
      note: '未入住',
      startDate: today.add(2, 'day').format('YYYY-MM-DD'),
      endDate: today.add(6, 'month').format('YYYY-MM-DD'),
      rentAmount: 1400,
      depositAmount: 800,
    };
    await f.req
      .patch(path + '/before-move-in')
      .set(headers)
      .send(input)
      .expect(204);
    await app
      .get(BillingEngineService)
      .billUpTo(f.id, { horizon: today.add(2, 'day').toDate() });
    expect(
      (await db.manager.findBy(Bill, { leaseId: f.id }))
        .map((b) => b.totalAmount)
        .sort(),
    ).toEqual([1400, 800]);
    await f.req
      .post(path + '/payments')
      .set(headers)
      .send({ requestId: randomUUID(), amount: 10, method: 'CASH' })
      .expect(201);
    const paid = await get();
    expect(paid.canEdit).toBe(false);
    const snapshot = async () => ({
      lease: await db.manager.findOneByOrFail(Lease, { id: f.id }),
      bills: await db.manager.find(Bill, {
        where: { leaseId: f.id },
        order: { id: 'ASC' },
      }),
      payments: await db.manager.find(Payment, {
        where: { leaseId: f.id },
        relations: { allocations: true },
      }),
    });
    const before = await snapshot();
    expect(before.payments).toMatchObject([
      { amount: 10, allocations: [{ amount: 10 }] },
    ]);
    await f.req
      .patch(path + '/before-move-in')
      .set(headers)
      .send({ ...input, rentAmount: 1700 })
      .expect(409);
    await f.req
      .patch(path + '/before-move-in')
      .set(headers)
      .send({ ...input, revision: paid.updatedAt })
      .expect(409);
    expect(await snapshot()).toEqual(before);
  });
  it('同一时间只能有一条待生效费用调整，租期与押金立即变更且不改实收', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const path = '/api/v1/staff/leases/' + f.id;
    const get = async () =>
      (await f.req.get(path).set(headers).expect(200)).body.data;
    const original = await get();
    const amend = () =>
      f.req
        .post(path + '/amendments')
        .set(headers)
        .send({
          effectiveDate: original.billingDates[0],
          rentAmount: 1100,
          reason: '调整',
        });
    expect(
      (await Promise.all([amend(), amend()])).map((r) => r.status).sort(),
    ).toEqual([204, 409]);
    const term = {
      revision: (await get()).updatedAt,
      endDate: today.add(5, 'month').format('YYYY-MM-DD'),
      autoRenew: false,
      reason: '缩短',
    };
    await f.req
      .post(path + '/term')
      .set(headers)
      .send(term)
      .expect(204);
    const changed = await get();
    expect(changed.endDate.slice(0, 10)).toBe(term.endDate);
    const supplement = await f.req
      .post(path + '/deposit')
      .set(headers)
      .send({
        revision: changed.updatedAt,
        depositAmount: 1250,
        reason: '增加',
      })
      .expect(200);
    expect(supplement.body.data).toMatchObject({
      remaining: 250,
      statementId: expect.any(String),
    });

    expect(
      await db.manager.findOneByOrFail(Deposit, { leaseId: f.id }),
    ).toMatchObject({ amount: 1250, paidAmount: 1000 });
    expect(await db.manager.countBy(Payment, { leaseId: f.id })).toBe(1);
    expect(await get()).toMatchObject({
      rentAmount: 1000,
      depositAmount: 1250,
    });
  });
  it('押金下调在减免未收部分后仅退实际多收，过期请求不能重复生成', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const path = '/api/v1/staff/leases/' + f.id;
    const get = async () =>
      (await f.req.get(path).set(headers).expect(200)).body.data;
    const adjust = (revision: string, depositAmount: number) =>
      f.req
        .post(path + '/deposit')
        .set(headers)
        .send({ revision, depositAmount, reason: '协商调整' });
    await adjust((await get()).updatedAt, 1300).expect(200);
    const current = await get();
    await adjust(current.updatedAt, 800).expect(200);
    await adjust(current.updatedAt, 600).expect(409);
    const latest = await get();
    await adjust(latest.updatedAt, 600).expect(409);
    expect((await get()).updatedAt).toBe(latest.updatedAt);
    const refunds = await db.manager.findBy(Bill, {
      leaseId: f.id,
      status: BillStatus.REFUND_PENDING,
    });
    expect(
      refunds.reduce((sum, b) => sum + b.totalAmount! - b.paidAmount, 0),
    ).toBe(-200);
    expect(await db.manager.countBy(Payment, { leaseId: f.id })).toBe(1);
  });
  it('改期需核对原计划，取消后目标房重新可选', async () => {
    enterFixture(app, headers);
    const f = await createPaidLease(app, headers);
    const path = '/api/v1/staff/leases/' + f.id;
    const target = await db.manager.findOneByOrFail(Room, {
      apartmentId: f.apartmentId,
      roomNo: '102',
    });
    const first = today.add(1, 'day').format('YYYY-MM-DD');
    const plan = {
      targetRoomId: target.id,
      handoverDate: first,
      planNote: '交接',
    };
    const schedule = (data: object) =>
      f.req
        .post(path + '/transfer-plan')
        .set(headers)
        .send(data);
    const available = async () =>
      (
        await f.req
          .get('/api/v1/staff/rooms/options')
          .set(headers)
          .query({ roomId: target.id, status: 'VACANT', availableFrom: first })
          .expect(200)
      ).body.data.items;
    await schedule(plan).expect(201);
    const states = async () =>
      (await f.req.get('/api/v1/staff/rooms/states').set(headers).expect(200))
        .body.data.items;
    expect(await states()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          roomNo: '101',
          days: [
            expect.objectContaining({
              plan: 'TRANSFER_OUT',
              planDate: first,
              occupancy: 'OCCUPIED',
              signing: 'BLOCKED',
            }),
          ],
        }),
        expect.objectContaining({
          roomNo: '102',
          days: [
            expect.objectContaining({
              plan: 'TRANSFER_IN',
              planDate: first,
              occupancy: 'VACANT',
              signing: 'BLOCKED',
            }),
          ],
        }),
      ]),
    );
    expect(await available()).toHaveLength(0);
    const next = {
      ...plan,
      previousRoomId: target.id,
      previousDate: first,
      handoverDate: today.add(2, 'day').format('YYYY-MM-DD'),
    };
    await schedule(next).expect(201);
    await schedule(next).expect(400);
    expect(
      (await f.req.get(path).set(headers).expect(200)).body.data,
    ).toMatchObject({
      plannedTransferDate: next.handoverDate,
      planNote: '交接',
    });
    await f.req
      .delete(path + '/transfer-plan')
      .set(headers)
      .expect(204);
    expect(await available()).toHaveLength(1);
    expect(await states()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          roomNo: '102',
          days: [expect.objectContaining({ plan: 'NONE', signing: 'DIRECT' })],
        }),
      ]),
    );
  });
  it('换房预留排除其他签约，换房时按天退租并抵扣新房首期，金额变化整体回滚', async () => {
    enterFixture(app, headers);
    const f = await createPaidLease(app, headers);
    const path = '/api/v1/staff/leases/' + f.id;
    const target = await db.manager.findOneByOrFail(Room, {
      apartmentId: f.apartmentId,
      roomNo: '102',
    });
    const plan = {
      targetRoomId: target.id,
      handoverDate: today.format('YYYY-MM-DD'),
    };
    await f.req
      .post(path + '/transfer-plan')
      .set(headers)
      .send(plan)
      .expect(201);
    await f.req
      .post('/api/v1/staff/leases')
      .set(headers)
      .send({
        roomId: target.id,
        tenant: { name: '其他租客', phone: '13900001234' },
        startDate: plan.handoverDate,
        endDate: today.add(5, 'month').format('YYYY-MM-DD'),
        rentCycle: 'MONTHLY',
        rentAmount: 1200,
        waterUnitPrice: 4,
        powerUnitPrice: 1,
        initialWaterReading: 0,
        initialPowerReading: 0,
      })
      .expect(409);
    const data = {
      ...plan,
      collectFirst: true,
      fees: [],
      rentAmount: 1500,
      newEndDate: null,
      initialPowerReading: 0,
      initialWaterReading: 0,
      finalPowerReading: 0,
      finalWaterReading: 0,
    };
    const quote = (
      await f.req
        .post(path + '/transfer/preview')
        .set(headers)
        .send(data)
        .expect(200)
    ).body.data;
    expect(quote.rentAdjustmentAmount).toBeLessThan(0);
    expect(quote.netAmount).toBeCloseTo(1500 + quote.rentAdjustmentAmount);
    const run = (amount: number) =>
      f.req
        .post(path + '/transfer')
        .set(headers)
        .send({
          ...data,
          paymentMethod: 'CASH',
          paymentAmount: amount,
          expectedNetAmount: amount,
        });
    await run(5).expect(400);
    expect(await db.manager.countBy(Lease, { roomId: target.id })).toBe(0);
    const order = { id: 'ASC' } as const;
    /** 检查两间房和该公寓的全部资金、验收记录，避免仅验证 HTTP 失败。 */
    const snapshot = async () => ({
      rooms: await db.manager.find(Room, { order }),
      leases: await db.manager.find(Lease, { order }),
      bills: await db.manager.find(Bill, { order }),
      deposits: await db.manager.find(Deposit, {
        relations: { transactions: true },
        order: { ...order, transactions: order },
      }),
      payments: await db.manager.find(Payment, { order }),
      checkouts: await db.manager.find(Checkout, { order }),
      settlements: await db.manager.find(Settlement, { order }),
    });
    const before = await snapshot();
    const signer = app.get(SignTransferLeaseService);
    const sign = signer.signTransferLease.bind(signer);
    const fault = jest
      .spyOn(signer, 'signTransferLease')
      .mockImplementationOnce(async (...args) => {
        await sign(...args);
        throw new ConflictException('模拟新约写入后失败');
      });
    try {
      const failed = await run(quote.netAmount).expect(409);
      expect(failed.body.message).toContain('模拟新约写入后失败');
    } finally {
      fault.mockRestore();
    }
    expect(await snapshot()).toEqual(before);
    const result = await run(quote.netAmount).expect(201);
    const committed = await snapshot();
    await run(quote.netAmount).expect(400);
    expect(await snapshot()).toEqual(committed);
    const id = result.body.data.renewal.leaseId as string;
    expect(await db.manager.findOneByOrFail(Lease, { id })).toMatchObject({
      endDate: null,
      transferFromLeaseId: f.id,
    });
    expect(
      await db.manager.findOneByOrFail(Bill, { leaseId: id, name: '房租' }),
    ).toMatchObject({ paidAmount: 1500, status: 'PAID' });
    expect(
      await db.manager.findOneByOrFail(Payment, { leaseId: id }),
    ).toMatchObject({ amount: quote.netAmount });
  });
  it('预览协商变更后发生出账，须重新确认实际生效账期', async () => {
    enterFixture(app, headers);
    const { id, req } = await fixture();
    const path = '/api/v1/staff/leases/' + id + '/amendments';
    const input = {
      effectiveDate: today.format('YYYY-MM-DD'),
      rentAmount: 1200,
      reason: '双方约定',
    };
    const quote = await req
      .post(path + '/preview')
      .set(headers)
      .send(input)
      .expect(200);
    const effectiveDate = quote.body.data.effectiveDate as string;
    expect(
      (await db.getRepository(Lease).findOneByOrFail({ id })).rentChanges ?? [],
    ).toHaveLength(0);
    await app
      .get(BillingEngineService)
      .billUpTo(id, { horizon: startOfDay(effectiveDate).toDate() });
    await req
      .post(path)
      .set(headers)
      .send({ ...input, expectedEffectiveDate: effectiveDate })
      .expect(409);
    const next = await req
      .post(path + '/preview')
      .set(headers)
      .send(input)
      .expect(200);
    expect(next.body.data.effectiveDate > effectiveDate).toBe(true);
    await req
      .post(path)
      .set(headers)
      .send({ ...input, expectedEffectiveDate: next.body.data.effectiveDate })
      .expect(204);
    expect(
      (await db.getRepository(Lease).findOneByOrFail({ id })).rentChanges,
    ).toHaveLength(1);
  });

  it('月中协商在下次出账生效，整期采用新租金、附加费和水电单价', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const effectiveDate = today.add(10, 'day').format('YYYY-MM-DD');
    const url = `/api/v1/staff/leases/${f.id}`;
    const payload = {
      effectiveDate,
      rentAmount: 700,
      paymentDay: 12,
      waterUnitPrice: 5,
      powerUnitPrice: 1.2,
      fees: [{ name: '管理费', amount: 45 }],
      reason: '双方协商变更',
    };
    await f.req
      .post(url + '/amendments')
      .set(headers)
      .send(payload)
      .expect(204);
    await f.req
      .post(url + '/amendments')
      .set(headers)
      .send(payload)
      .expect(409);
    const contract = await f.req.get(url).set(headers).expect(200);
    const nextDay = today.add(1, 'month');
    expect(contract.body.data.rentChanges).toMatchObject([
      {
        ...payload,
        requestedDate: effectiveDate,
        effectiveDate: nextDay.format('YYYY-MM-DD'),
      },
    ]);
    const bills = db.getRepository(Bill);
    expect(
      await bills.findOneByOrFail({ leaseId: f.id, name: '房租' }),
    ).toMatchObject({
      totalAmount: 1000,
      paidAmount: 1000,
    });
    expect(
      await bills.countBy({
        correctionId: contract.body.data.rentChanges[0].id,
      }),
    ).toBe(0);
    expect(await db.getRepository(Payment).countBy({ leaseId: f.id })).toBe(1);
    await app
      .get(BillingEngineService)
      .billUpTo(f.id, { horizon: today.add(1, 'month').toDate() });
    expect(
      await bills.findOneByOrFail({
        leaseId: f.id,
        name: '房租',
        billingCycleStart: today.add(1, 'month').toDate(),
      }),
    ).toMatchObject({
      totalAmount: 700,
      dueDate: today.add(1, 'month').date(12).format('YYYY-MM-DD'),
    });
    expect(
      await bills.findOneByOrFail({ leaseId: f.id, name: '管理费' }),
    ).toMatchObject({ totalAmount: 45 });
    expect(
      await bills.findOneByOrFail({ leaseId: f.id, name: '水费' }),
    ).toMatchObject({ meterUnitPrice: 5 });
    expect(
      await bills.findOneByOrFail({ leaseId: f.id, name: '电费' }),
    ).toMatchObject({ meterUnitPrice: 1.2 });
  });

  it.each([false, true])(
    '出租合同待生效变更可更正及撤销，撤销=%s',
    async (cancel) => {
      enterFixture(app, headers);
      const f = await fixture();
      const repo = db.getRepository(Lease);
      const original = await repo.findOneByOrFail({ id: f.id });
      const day = startOfDay(original.nextBillingDate!);
      const path = `/api/v1/staff/leases/${f.id}`;

      await f.req
        .post(path + '/amendments')
        .set(headers)
        .send({
          effectiveDate: today.format('YYYY-MM-DD'),
          rentAmount: 900,
          reason: '双方确认',
        })
        .expect(204);
      const scheduled = await repo.findOneByOrFail({ id: f.id });
      const change = scheduled.rentChanges![0];
      const mutation = path + '/amendments/' + change.id;
      expect(
        (await f.req.get(path).set(headers).expect(200)).body.data
          .editableRentChangeIds,
      ).toEqual([change.id]);
      await f.req
        .patch(mutation)
        .set(headers)
        .send({
          revision: 0,
          rentAmount: 880,
          waterUnitPrice: 5,
          reason: '核对协商记录',
        })
        .expect(204);
      await f.req
        .post(mutation + '/cancel')
        .set(headers)
        .send({ revision: 0 })
        .expect(409);
      const corrected = (await repo.findOneByOrFail({ id: f.id }))
        .rentChanges![0];
      expect(corrected).toMatchObject({
        id: change.id,
        effectiveDate: change.effectiveDate,
        revision: 1,
        rentAmount: 880,
        previousRevisions: [{ rentAmount: 900 }],
      });
      if (cancel) {
        await f.req
          .post(mutation + '/cancel')
          .set(headers)
          .send({ revision: 1 })
          .expect(204);
        const restored = await repo.findOneByOrFail({ id: f.id });
        expect(restored.endDate).toEqual(original.endDate);
        expect(restored.rentChanges![0].cancelledAt).toBeTruthy();
      }
      await app
        .get(BillingEngineService)
        .billUpTo(f.id, { horizon: day.toDate() });
      expect(
        await db.getRepository(Bill).findOneByOrFail({
          leaseId: f.id,
          name: '房租',
          billingCycleStart: day.toDate(),
        }),
      ).toMatchObject({ totalAmount: cancel ? 1000 : 880 });
      expect(
        (await f.req.get(path).set(headers).expect(200)).body.data
          .editableRentChangeIds,
      ).toEqual([]);
      await f.req
        .patch(mutation)
        .set(headers)
        .send({
          revision: cancel ? 2 : 1,
          rentAmount: 800,
          reason: '尝试修改已出账记录',
        })
        .expect(409);
    },
  );

  it('迁移按存量续约记录还原出账版本及当时的水电单价', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const engine = app.get(BillingEngineService);
    await engine.billUpTo(f.id, { horizon: today.add(1, 'month').toDate() });
    await f.req
      .post(`/api/v1/staff/leases/${f.id}/renew`)
      .set(headers)
      .send({
        waterUnitPrice: 5,
        endDate: today.add(2, 'year').format('YYYY-MM-DD'),
      })
      .expect(201);
    await engine.billUpTo(f.id, { horizon: today.add(2, 'month').toDate() });
    const renewal = await db.manager.findOneByOrFail(Lease, { id: f.id });
    const runner = (await migrationDatabase()).createQueryRunner();
    await runner.startTransaction();
    try {
      const migration = new LeaseCorrections1796860800000();
      await migration.down(runner);
      await migration.up(runner);
      const water = await runner.manager.getRepository(Bill).find({
        where: { leaseId: f.id, name: '水费' },
        order: { billingCycleStart: 'ASC' },
      });
      expect(water).toMatchObject([
        { termsVersionId: null, meterUnitPrice: 4 },
        { termsVersionId: renewal.termsVersionId, meterUnitPrice: 5 },
      ]);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });
});
