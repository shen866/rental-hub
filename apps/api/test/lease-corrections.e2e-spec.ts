import { saveRoleWithPermissions } from '../src/modules/identity/role-permissions';
import { LeaseCorrections1796860800000 } from '../src/database/migrations/1796860800000-LeaseCorrections';
import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { LeaseBillingCursorService } from '../src/modules/leases';
import { BillingEngineService } from '../src/modules/bills';
import { User } from '../src/modules/identity/entities/user.entity';
import { DataSource } from 'typeorm';
import { createPaidLease } from './paid-lease.fixture';
import { createTestApp, createUser } from './helpers';
import { Bill, BillStatus } from '../src/modules/bills/entities/bill.entity';
import { Lease } from '../src/modules/leases/entities/lease.entity';
import { Payment } from '../src/modules/bills/entities/payment.entity';
import { LeaseCorrectionVersionDto } from '../src/modules/leases/dto/lease-correction.dto';
import { businessDateStart, startOfDay } from '../src/common/utils/date.util';

describe('租约录入更正', () => {
  let app: INestApplication, db: DataSource, headers: Record<string, string>;
  const today = startOfDay(businessDateStart());
  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
    headers = (await createUser(app, 'owner')).headers;
  });
  afterAll(() => app.close());

  /** 从租约正常入口签约，后续预览和确认使用 HTTP 契约。 */
  async function fixture(paymentAmount?: number) {
    const { id, req } = await createPaidLease(app, headers, {
      startDate: today.format('YYYY-MM-DD'),
      paymentAmount,
    });
    const path = `/api/v1/staff/leases/${id}/corrections`;
    const versions = async () =>
      (
        await req
          .get(path + '/versions')
          .set(headers)
          .expect(200)
      ).body.data as LeaseCorrectionVersionDto[];
    const preview = (input: object) =>
      req
        .post(path + '/preview')
        .set(headers)
        .send(input);
    const submit = (input: object) => req.post(path).set(headers).send(input);
    return { id, req, versions, preview, submit };
  }

  it('已结清租金调减只生成待退款，重复请求及再次更正均保留原现金', async () => {
    const f = await fixture();
    const [version] = await f.versions();
    const input = { ...version, rentAmount: 800, reason: '纸质合同租金为八百' };
    const preview = (await f.preview(input).expect(201)).body.data;
    expect(preview.lines).toMatchObject([
      { name: '房租', amount: -200, collected: 1000 },
    ]);
    const payload = {
      ...input,
      requestId: randomUUID(),
      previewToken: preview.token,
    };
    await Promise.all([
      f.submit(payload).expect(201),
      f.submit(payload).expect(201),
    ]);
    const repo = db.getRepository(Bill);
    const refund = await repo.findOneByOrFail({
      correctionId: payload.requestId,
    });
    expect(refund).toMatchObject({
      totalAmount: -200,
      status: BillStatus.REFUND_PENDING,
    });
    expect(
      await repo.findOneByOrFail({ id: refund.adjustsBillId! }),
    ).toMatchObject({
      issuedAmount: 1000,
      totalAmount: 1000,
      paidAmount: 1000,
    });
    expect(await db.getRepository(Payment).countBy({ leaseId: f.id })).toBe(1);
    const next = {
      ...(await f.versions())[0],
      rentAmount: 850,
      reason: '复核',
    };
    expect((await f.preview(next).expect(201)).body.data.lines).toMatchObject([
      { amount: 50 },
    ]);
    await f.submit({ ...payload, reason: '重用请求' }).expect(409);
  });

  it('收款使预览过期，确认失败时合同与差额均不写入', async () => {
    const f = await fixture(1);
    const input = {
      ...(await f.versions())[0],
      rentAmount: 900,
      reason: '核对合同',
    };
    const preview = (await f.preview(input).expect(201)).body.data;
    await f.req
      .post(`/api/v1/staff/leases/${f.id}/payments`)
      .set(headers)
      .send({ requestId: randomUUID(), amount: 2, method: 'CASH' })
      .expect(201);
    const requestId = randomUUID();
    await f
      .submit({ ...input, requestId, previewToken: preview.token })
      .expect(409);
    expect(
      await db.getRepository(Lease).findOneByOrFail({ id: f.id }),
    ).toMatchObject({ rentAmount: 1000 });
    expect(
      await db.getRepository(Bill).countBy({ correctionId: requestId }),
    ).toBe(0);
  });

  it('原签约更正限定在该版本，漏录附加费可以补收后再更正', async () => {
    const f = await fixture();
    await f.req
      .post(`/api/v1/staff/leases/${f.id}/renew`)
      .set(headers)
      .send({
        rentAmount: 1500,
        endDate: today.add(2, 'year').format('YYYY-MM-DD'),
      })
      .expect(201);
    const [, original] = await f.versions();
    const change = {
      ...original,
      rentAmount: 950,
      fees: [{ name: '管理费', amount: 45 }],
      reason: '原合同复核',
    };
    const preview = (await f.preview(change).expect(201)).body.data;
    expect(preview.lines).toHaveLength(2);
    await f
      .submit({
        ...change,
        requestId: randomUUID(),
        previewToken: preview.token,
      })
      .expect(201);
    const [latest, corrected] = await f.versions();
    expect(latest.rentAmount).toBe(1500);
    expect(corrected.rentAmount).toBe(950);
    const removal = { ...corrected, fees: [], reason: '撤回漏录费用' };
    const second = (await f.preview(removal).expect(201)).body.data;
    expect(second.lines).toMatchObject([{ name: '管理费', amount: -45 }]);
    await f
      .submit({
        ...removal,
        requestId: randomUUID(),
        previewToken: second.token,
      })
      .expect(201);
  });
  it('已出水费按实际用量补差，待抄电费按更正后的单价首次出账', async () => {
    const f = await fixture();
    await app
      .get(BillingEngineService)
      .billUpTo(f.id, { horizon: today.add(1, 'month').toDate() });
    const repo = db.getRepository(Bill);
    const water = await repo.findOneByOrFail({ leaseId: f.id, name: '水费' });
    const power = await repo.findOneByOrFail({ leaseId: f.id, name: '电费' });
    const read = (id: string, value: number) =>
      f.req
        .post(`/api/v1/staff/bills/${id}/utility-reading`)
        .set(headers)
        .send({ currentReading: value })
        .expect(201);
    await read(water.id, 10);
    const input = {
      ...(await f.versions())[0],
      waterUnitPrice: 4.25,
      powerUnitPrice: 0.9,
      reason: '水电合同附件',
    };
    const preview = (await f.preview(input).expect(201)).body.data;
    expect(preview.lines).toMatchObject([{ name: '水费', amount: 2.5 }]);
    const requestId = randomUUID();
    await f
      .submit({ ...input, requestId, previewToken: preview.token })
      .expect(201);
    expect(await repo.findOneByOrFail({ id: water.id })).toMatchObject({
      issuedAmount: 40,
      totalAmount: 40,
    });
    expect(
      await repo.findOneByOrFail({ correctionId: requestId }),
    ).toMatchObject({
      adjustsBillId: water.id,
      statementId: requestId,
      totalAmount: 2.5,
    });
    await read(power.id, 10);
    expect(await repo.findOneByOrFail({ id: power.id })).toMatchObject({
      issuedAmount: 9,
    });
  });

  it('部分收款的应退差额只计实收，租约管理岗位可改备注但不能越权调账', async () => {
    const f = await fixture(1900);
    const account = await createUser(app, 'operator');
    const role = await db.transaction((manager) =>
      saveRoleWithPermissions(manager, {
        code: 'correction-clerk',
        name: '合同录入',
        permissions: ['lease:view', 'lease:manage'],
        system: false,
      }),
    );
    await db.getRepository(User).update(account.userId, { roleId: role.id });
    const version = (await f.versions())[0];
    const input = { ...version, rentAmount: 800, reason: '租金更正' };
    const preview = (await f.preview(input).expect(201)).body.data;
    const line = preview.lines[0];
    expect(line.refund).toBe(Math.max(0, line.collected - 800));
    const payload = {
      ...input,
      requestId: randomUUID(),
      previewToken: preview.token,
    };
    await f.req
      .post(`/api/v1/staff/leases/${f.id}/corrections`)
      .set(account.headers)
      .send(payload)
      .expect(403);
    await f.submit(payload).expect(201);
    const next = {
      ...(await f.versions())[0],
      note: '已核对档案',
      reason: '补充备注',
    };
    const path = `/api/v1/staff/leases/${f.id}/corrections`;
    const note = (
      await f.req
        .post(path + '/preview')
        .set(account.headers)
        .send(next)
        .expect(201)
    ).body.data;
    expect(note.lines).toEqual([]);
    await f.req
      .post(path)
      .set(account.headers)
      .send({ ...next, requestId: randomUUID(), previewToken: note.token })
      .expect(201);
    expect(
      await db.getRepository(Lease).findOneByOrFail({ id: f.id }),
    ).toMatchObject({ note: next.note });
  });
  it('当前版本补录附加费后重跑出账，原账期仅留一张补收，下一期按正确条款出账', async () => {
    const f = await fixture(1);
    const change = {
      ...(await f.versions())[0],
      rentAmount: 850,
      fees: [{ name: '管理费', amount: 30 }],
      reason: '补录合同附加条款',
    };
    const preview = (await f.preview(change).expect(201)).body.data;
    await f
      .submit({
        ...change,
        requestId: randomUUID(),
        previewToken: preview.token,
      })
      .expect(201);
    await app
      .get(LeaseBillingCursorService)
      .resetIfAfter(db.manager, f.id, today.toDate());
    await app
      .get(BillingEngineService)
      .billUpTo(f.id, { horizon: today.add(1, 'month').toDate() });
    const repo = db.getRepository(Bill);
    const fees = await repo.find({
      where: { leaseId: f.id, name: '管理费' },
      order: { billingCycleStart: 'ASC' },
    });
    expect(fees).toMatchObject([
      { source: 'EXTRA', totalAmount: 30 },
      { source: 'PERIODIC', totalAmount: 30 },
    ]);
    expect(
      await repo.findOneByOrFail({
        leaseId: f.id,
        name: '房租',
        billingCycleStart: today.add(1, 'month').toDate(),
      }),
    ).toMatchObject({ issuedAmount: 850 });
  });

  it('迁移按存量续约记录还原出账版本及当时的水电单价', async () => {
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
    const [renewal] = await f.versions();
    const runner = db.createQueryRunner();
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
        { termsVersionId: renewal.versionId, meterUnitPrice: 5 },
      ]);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });
});
