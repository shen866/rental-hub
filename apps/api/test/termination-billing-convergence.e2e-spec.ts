import { INestApplication } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import request from 'supertest';
import { DataSource } from 'typeorm';
import {
  createTestApp,
  createUserAndOrg,
  randomPhone,
  TestAccount,
} from './helpers';

dayjs.extend(utc);

const today = () => dayjs.utc().startOf('day');

describe('终止前账单完整收敛（e2e）', () => {
  let app: INestApplication;
  let account: TestAccount;
  let dataSource: DataSource;

  beforeAll(async () => {
    app = await createTestApp();
    account = await createUserAndOrg(app, '终止收敛测试');
    dataSource = app.get(DataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  afterEach(async () => {
    const [result] = await dataSource.query(
      `WITH bill_amount_errors AS (
         SELECT b.id FROM bills b
         LEFT JOIN bill_items bi ON bi."billId" = b.id AND bi."deletedAt" IS NULL
         WHERE b."deletedAt" IS NULL
         GROUP BY b.id, b."totalAmount"
         HAVING b."totalAmount" <> COALESCE(SUM(bi.amount), 0)
       ), bill_payment_errors AS (
         SELECT b.id FROM bills b
         LEFT JOIN payments p ON p."billId" = b.id
         WHERE b."deletedAt" IS NULL
         GROUP BY b.id, b."paidAmount", b."openingPaidAmount"
         HAVING b."paidAmount" <> b."openingPaidAmount"
           + COALESCE(SUM(p.amount + p."discountAmount"), 0)
       ), expense_amount_errors AS (
         SELECT e.id FROM expenses e
         LEFT JOIN expense_items ei ON ei."expenseId" = e.id AND ei."deletedAt" IS NULL
         WHERE e."deletedAt" IS NULL
         GROUP BY e.id, e."totalAmount"
         HAVING e."totalAmount" <> COALESCE(SUM(ei.amount), 0)
       ), expense_payment_errors AS (
         SELECT e.id FROM expenses e
         LEFT JOIN disbursements d ON d."expenseId" = e.id
         WHERE e."deletedAt" IS NULL
         GROUP BY e.id, e."paidAmount"
         HAVING e."paidAmount" <> COALESCE(SUM(d.amount), 0)
       )
       SELECT (SELECT COUNT(*)::int FROM bill_amount_errors) AS bill_amount_errors,
         (SELECT COUNT(*)::int FROM bill_payment_errors) AS bill_payment_errors,
         (SELECT COUNT(*)::int FROM expense_amount_errors) AS expense_amount_errors,
         (SELECT COUNT(*)::int FROM expense_payment_errors) AS expense_payment_errors`,
    );
    expect(result).toEqual({
      bill_amount_errors: 0,
      bill_payment_errors: 0,
      expense_amount_errors: 0,
      expense_payment_errors: 0,
    });
  });

  const http = () => request(app.getHttpServer());

  /** 创建已交付公寓及其拿房合同，可指定合同起租 backlog。 */
  async function createMasterLease(monthsAgo: number) {
    const landlord = await http()
      .post('/api/v1/staff/landlords')
      .set(account.headers)
      .send({ name: '收敛测试房东', phone: randomPhone() })
      .expect(201);
    const apartment = await http()
      .post('/api/v1/staff/apartments')
      .set(account.headers)
      .send({ name: `收敛公寓-${randomPhone()}`, address: '测试路 1 号' })
      .expect(201);
    const apartmentId = apartment.body.data.id as string;
    await http()
      .post(`/api/v1/staff/apartments/${apartmentId}/rooms/batch`)
      .set(account.headers)
      .send({ rooms: [{ roomNo: '101', layout: '一室' }] })
      .expect(201);
    const startDate = today().subtract(monthsAgo, 'month');
    const masterLease = await http()
      .post('/api/v1/staff/master-leases')
      .set(account.headers)
      .send({
        apartmentId,
        landlordId: landlord.body.data.id,
        startDate: startDate.format('YYYY-MM-DD'),
        endDate: today().add(1, 'year').format('YYYY-MM-DD'),
        rentCycle: 'MONTHLY',
        rentAmount: 3000,
        depositAmount: 0,
        waterUnitPrice: 4,
        powerUnitPrice: 0.8,
        isDelivered: true,
        status: 'ACTIVE',
      })
      .expect(201);
    return {
      apartmentId,
      masterLeaseId: masterLease.body.data.id as string,
      startDate,
    };
  }

  /** 在已交付公寓中创建租客租约，签约路径先按日常 12 期上限补账。 */
  async function createLease(monthsAgo: number) {
    const master = await createMasterLease(0);
    const rooms = await http()
      .get(`/api/v1/staff/apartments/${master.apartmentId}`)
      .set(account.headers)
      .expect(200);
    const tenant = await http()
      .post('/api/v1/staff/tenants')
      .set(account.headers)
      .send({ name: '收敛测试租客', phone: randomPhone() })
      .expect(201);
    const startDate = today().subtract(monthsAgo, 'month');
    const lease = await http()
      .post('/api/v1/staff/leases')
      .set(account.headers)
      .send({
        roomId: rooms.body.data.rooms[0].id,
        tenantId: tenant.body.data.id,
        startDate: startDate.format('YYYY-MM-DD'),
        endDate: today().add(1, 'year').format('YYYY-MM-DD'),
        rentCycle: 'MONTHLY',
        rentAmount: 1500,
        waterUnitPrice: 5,
        powerUnitPrice: 1,
        initialWaterReading: 0,
        initialPowerReading: 0,
        status: 'ACTIVE',
      })
      .expect(201);
    return {
      leaseId: lease.body.data.id as string,
      startDate,
    };
  }

  /** 独立 SQL 计算应出账日期差集、重复账期和游标，不调用被改实现。 */
  async function leaseConvergence(leaseId: string, startDate: dayjs.Dayjs) {
    const terminateDate = today().format('YYYY-MM-DD');
    const [result] = await dataSource.query(
      `WITH expected AS (
         SELECT generate_series($2::date, $3::date, '1 month')::date AS billing_date
       ), actual AS (
         SELECT "billingDate"::date AS billing_date FROM bills
         WHERE "leaseId" = $1 AND source = 'PERIODIC'
           AND status NOT IN ('VOID', 'WRITTEN_OFF') AND "deletedAt" IS NULL
       ), duplicates AS (
         SELECT "billingDate" FROM bills
         WHERE "leaseId" = $1 AND source = 'PERIODIC'
           AND status NOT IN ('VOID', 'WRITTEN_OFF') AND "deletedAt" IS NULL
         GROUP BY "billingDate" HAVING COUNT(*) > 1
       )
       SELECT
         (SELECT COUNT(*)::int FROM expected e
          LEFT JOIN actual a ON a.billing_date = e.billing_date
          WHERE a.billing_date IS NULL) AS missing,
         (SELECT COUNT(*)::int FROM duplicates) AS duplicates,
         (SELECT COUNT(*)::int FROM actual) AS periods,
         (SELECT "nextBillingDate" FROM leases WHERE id = $1) AS cursor,
         (SELECT status FROM leases WHERE id = $1) AS status`,
      [leaseId, dayjs.utc(startDate).format('YYYY-MM-DD'), terminateDate],
    );
    return {
      ...result,
      converged: dayjs.utc(result.cursor).isAfter(terminateDate, 'day'),
    };
  }

  /** 独立 SQL 计算应付租金账期差集、重复账期和合同游标。 */
  async function masterLeaseConvergence(
    masterLeaseId: string,
    startDate: dayjs.Dayjs,
  ) {
    const terminateDate = today().format('YYYY-MM-DD');
    const [result] = await dataSource.query(
      `WITH expected AS (
         SELECT generate_series($2::date, $3::date, '1 month')::date AS billing_date
       ), actual AS (
         SELECT "billingDate"::date AS billing_date FROM expenses
         WHERE "masterLeaseId" = $1 AND source = 'CONTRACT' AND "billKind" = 'RENT'
           AND status <> 'VOID' AND "deletedAt" IS NULL
       ), duplicates AS (
         SELECT "billingDate" FROM expenses
         WHERE "masterLeaseId" = $1 AND source = 'CONTRACT' AND "billKind" = 'RENT'
           AND status <> 'VOID' AND "deletedAt" IS NULL
         GROUP BY "billingDate" HAVING COUNT(*) > 1
       )
       SELECT
         (SELECT COUNT(*)::int FROM expected e
          LEFT JOIN actual a ON a.billing_date = e.billing_date
          WHERE a.billing_date IS NULL) AS missing,
         (SELECT COUNT(*)::int FROM duplicates) AS duplicates,
         (SELECT COUNT(*)::int FROM actual) AS periods,
         (SELECT "nextBillingDate" FROM master_leases WHERE id = $1) AS cursor,
         (SELECT status FROM master_leases WHERE id = $1) AS status`,
      [masterLeaseId, dayjs.utc(startDate).format('YYYY-MM-DD'), terminateDate],
    );
    return {
      ...result,
      converged: dayjs.utc(result.cursor).isAfter(terminateDate, 'day'),
    };
  }

  it('无积压黄金数据：API、金额和终态可供前后差分', async () => {
    const { apartmentId, masterLeaseId } = await createMasterLease(0);
    const response = await http()
      .post(`/api/v1/staff/master-leases/${masterLeaseId}/terminate`)
      .set(account.headers)
      .send({ inspectionNote: '黄金验收', damageDeduction: 100 })
      .expect(201);
    await http()
      .post(`/api/v1/staff/master-leases/${masterLeaseId}/terminate`)
      .set(account.headers)
      .send({ inspectionNote: '黄金验收', damageDeduction: 100 })
      .expect(400);
    const [database] = await dataSource.query(
      `SELECT
         (SELECT COUNT(*)::int FROM checkouts
          WHERE "masterLeaseId"::text = $1::text AND status = 'SETTLED') AS checkouts,
         (SELECT COUNT(*)::int FROM settlements
          WHERE "masterLeaseId"::text = $1::text AND status = 'SETTLED') AS settlements,
         (SELECT COALESCE(SUM("totalAmount"), 0)::text FROM expenses
          WHERE "masterLeaseId"::text = $1::text AND source = 'CONTRACT' AND status <> 'VOID') AS expense_total,
         (SELECT status FROM master_leases WHERE id::text = $1::text) AS master_lease_status,
         (SELECT status FROM apartments WHERE id::text = $2::text) AS apartment_status,
         (SELECT "currentMasterLeaseId" FROM apartments WHERE id::text = $2::text) AS current_master_lease_id`,
      [masterLeaseId, apartmentId],
    );
    const golden = {
      api: {
        masterLeaseStatus: response.body.data.masterLease.status,
        checkoutStatus: response.body.data.checkout.status,
        settlementStatus: response.body.data.settlement.status,
        damageAmount: response.body.data.settlement.damageAmount,
        outstandingAmount: response.body.data.settlement.outstandingAmount,
        depositAppliedAmount:
          response.body.data.settlement.depositAppliedAmount,
        depositReturnedAmount:
          response.body.data.settlement.depositReturnedAmount,
      },
      database,
    };
    console.log(`GOLDEN_RESULT=${JSON.stringify(golden)}`);
    expect(golden).toEqual({
      api: {
        masterLeaseStatus: 'TERMINATED',
        checkoutStatus: 'SETTLED',
        settlementStatus: 'SETTLED',
        damageAmount: 100,
        outstandingAmount: 3000,
        depositAppliedAmount: 0,
        depositReturnedAmount: 0,
      },
      database: {
        checkouts: 1,
        settlements: 1,
        expense_total: '3000.00',
        master_lease_status: 'TERMINATED',
        apartment_status: 'TERMINATED',
        current_master_lease_id: null,
      },
    });
  });

  it('两阶段退租：TERMINATING 结算仍补齐所有到期周期账单', async () => {
    const { leaseId, startDate } = await createLease(14);
    const initiated = await http()
      .post(`/api/v1/staff/leases/${leaseId}/terminate`)
      .set(account.headers)
      .send({
        initiateOnly: true,
        terminationReason: 'MUTUAL',
        terminateDate: today().format('YYYY-MM-DD'),
      })
      .expect(201);
    expect(initiated.body.data.checkoutId).toEqual(expect.any(String));

    await http()
      .post(`/api/v1/staff/checkouts/${initiated.body.data.checkoutId}/settle`)
      .set(account.headers)
      .send({ inspectionNote: '两阶段结算' })
      .expect(201);

    const result = await leaseConvergence(leaseId, startDate);
    console.log(`TWO_STAGE_BEFORE_AFTER=${JSON.stringify(result)}`);
    expect(result).toMatchObject({
      missing: 0,
      duplicates: 0,
      periods: 15,
      converged: true,
      status: 'TERMINATED',
    });
  });

  it('一步退租：超过 12 期积压也在终止前完整收敛', async () => {
    const { leaseId, startDate } = await createLease(30);
    await http()
      .post(`/api/v1/staff/leases/${leaseId}/terminate`)
      .set(account.headers)
      .send({
        terminationReason: 'MUTUAL',
        terminateDate: today().format('YYYY-MM-DD'),
      })
      .expect(201);

    const result = await leaseConvergence(leaseId, startDate);
    console.log(`LEASE_BACKLOG_BEFORE_AFTER=${JSON.stringify(result)}`);
    expect(result).toMatchObject({
      missing: 0,
      duplicates: 0,
      periods: 31,
      converged: true,
      status: 'TERMINATED',
    });
  });

  it('强制清退：TERMINATING 拿房终止仍补齐所有到期应付', async () => {
    const { masterLeaseId, startDate } = await createMasterLease(14);
    const accepted = await http()
      .post(`/api/v1/staff/master-leases/${masterLeaseId}/force-terminate`)
      .set(account.headers)
      .send({})
      .expect(202);
    const taskId = accepted.body.data.taskId as string;
    let status = accepted.body.data.status;
    for (let attempt = 0; attempt < 150 && status !== 'SUCCEEDED'; attempt++) {
      if (status === 'FAILED') throw new Error('强制清退任务失败');
      await new Promise((resolve) => setTimeout(resolve, 100));
      const task = await http()
        .get(`/api/v1/staff/master-leases/termination-tasks/${taskId}`)
        .set(account.headers)
        .expect(200);
      status = task.body.data.status;
    }
    expect(status).toBe('SUCCEEDED');

    const result = await masterLeaseConvergence(masterLeaseId, startDate);
    console.log(`FORCE_BEFORE_AFTER=${JSON.stringify(result)}`);
    expect(result).toMatchObject({
      missing: 0,
      duplicates: 0,
      periods: 15,
      converged: true,
      status: 'TERMINATED',
    });
  });

  it('普通拿房终止：超过 12 期积压也在终止前完整收敛', async () => {
    const { masterLeaseId, startDate } = await createMasterLease(30);
    await http()
      .post(`/api/v1/staff/master-leases/${masterLeaseId}/terminate`)
      .set(account.headers)
      .send({})
      .expect(201);

    const result = await masterLeaseConvergence(masterLeaseId, startDate);
    console.log(`MASTER_BACKLOG_BEFORE_AFTER=${JSON.stringify(result)}`);
    expect(result).toMatchObject({
      missing: 0,
      duplicates: 0,
      periods: 31,
      converged: true,
      status: 'TERMINATED',
    });
  });
});
