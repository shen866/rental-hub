import request from 'supertest';
import {
  createMember,
  createTestApp,
  createUser,
  enterFixture,
  nextPhone,
} from './helpers';
import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import {
  Room,
  RoomStatus,
} from '../src/modules/apartments/entities/room.entity';
import {
  Bill,
  BillSource,
  BillStatus,
} from '../src/modules/bills/entities/bill.entity';
import { BillCategory } from '../src/modules/bills/entities/receivable.types';
import { PaymentRefund } from '../src/modules/bills/entities/payment-refund.entity';
import { Payment } from '../src/modules/bills/entities/payment.entity';
import { PaymentAllocation } from '../src/modules/bills/entities/payment-allocation.entity';
import { PaymentMethod } from '../src/shared/payment-method.enum';
import { PaymentsService } from '../src/modules/bills/services/payments.service';
import { Landlord } from '../src/modules/landlords/entities/landlord.entity';
import {
  Lease,
  LeaseStatus,
  RentCycle,
} from '../src/modules/leases/entities/lease.entity';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../src/modules/master-leases/entities/master-lease.entity';
import { Tenant } from '../src/modules/tenants/entities/tenant.entity';

const date = (value: string) => new Date(`${value}T00:00:00Z`);

describe('Payment refunds with PostgreSQL (integration)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let operatorId: string;
  let headers: Record<string, string>;

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    ({ userId: operatorId, headers } = await createUser(app, 'owner'));
  });

  afterAll(async () => {
    await app.close();
  });

  it('退还原收款时优先退未分配余额，再回滚账单核销且原流水金额不变', async () => {
    const apartment = { id: enterFixture(app, headers) };
    const landlord = await dataSource.getRepository(Landlord).save({
      name: '退款测试房东',
      phone: nextPhone(),
    });

    const masterLease = await dataSource.getRepository(MasterLease).save({
      apartmentId: apartment.id,
      landlordId: landlord.id,
      rentAmount: 3000,
      rentCycle: RentCycle.MONTHLY,
      depositAmount: 0,
      waterUnitPrice: 4,
      powerUnitPrice: 0.8,
      startDate: date('2026-01-01'),
      endDate: date('2099-12-31'),
      status: MasterLeaseStatus.ACTIVE,
      takenOverAt: new Date(),
    });
    await dataSource.query(
      'INSERT INTO apartment_management ("apartmentId","currentMasterLeaseId") VALUES ($1,$2)',
      [apartment.id, masterLease.id],
    );
    const room = await dataSource.getRepository(Room).save({
      apartmentId: apartment.id,
      roomNo: '101',
      bedroomCount: 1,
      livingRoomCount: 1,
      status: RoomStatus.OCCUPIED,
      managedAt: new Date(),
    });
    const tenant = await dataSource.getRepository(Tenant).save({
      name: '退款测试租客',
      phone: nextPhone(),
    });
    const lease = await dataSource.getRepository(Lease).save({
      ref: `REFUND-E2E-${randomUUID()}`,
      roomId: room.id,
      masterLeaseId: masterLease.id,
      tenantId: tenant.id,
      startDate: date('2026-01-01'),
      endDate: date('2099-12-31'),
      autoRenew: false,
      rentAmount: 1000,
      rentCycle: RentCycle.MONTHLY,
      depositAmount: 0,
      keyDepositAmount: 0,
      waterUnitPrice: 4,
      powerUnitPrice: 0.8,
      status: LeaseStatus.ACTIVE,
    });
    const bill = await dataSource.getRepository(Bill).save({
      leaseId: lease.id,
      ref: `REFUND-BILL-${randomUUID()}`,
      name: '租金',
      category: BillCategory.RENT,
      billingCycleStart: date('2026-11-01'),
      periodEnd: date('2026-11-30'),
      billingDate: date('2026-11-01'),
      periodStart: date('2026-11-01'),
      dueDate: date('2026-11-10'),
      status: BillStatus.PAID,
      source: BillSource.PERIODIC,
      totalAmount: 100,
      confirmedAmount: 100,
      paidAmount: 100,
    });
    const payment = await dataSource.getRepository(Payment).save({
      leaseId: lease.id,
      requestId: randomUUID(),
      recordedById: operatorId,
      amount: 120,
      discountAmount: 0,
      unallocatedAmount: 20,
      method: PaymentMethod.BANK_TRANSFER,
      paidAt: new Date(),
    });
    await dataSource.query(
      'INSERT INTO payment_bills ("paymentId","billId","isPrimary") VALUES ($1,$2,true)',
      [payment.id, bill.id],
    );
    expect(
      await dataSource
        .getRepository(Payment)
        .findOneByOrFail({ id: payment.id }),
    ).toMatchObject({ billId: bill.id });
    await expect(
      dataSource.query(
        'UPDATE bill_statement_items SET "issuedAmount"=1 WHERE "billId"=$1',
        [bill.id],
      ),
    ).rejects.toThrow('已出具账单的费用及出账金额不能更改');
    await dataSource.getRepository(PaymentAllocation).save({
      paymentId: payment.id,
      billId: bill.id,
      amount: 100,
      discountAmount: 0,
    });

    const refund = await app
      .get(PaymentsService)
      .recordPaymentRefund(payment.id, operatorId, {
        requestId: randomUUID(),
        amount: 40,
        method: PaymentMethod.BANK_TRANSFER,
      });

    const persistedPayment = await dataSource
      .getRepository(Payment)
      .findOneByOrFail({ id: payment.id });
    const persistedBill = await dataSource
      .getRepository(Bill)
      .findOneByOrFail({ id: bill.id });
    const allocations = await dataSource
      .getRepository(PaymentAllocation)
      .findBy({ paymentId: payment.id });

    expect(refund.amount).toBe(40);
    expect(persistedPayment).toMatchObject({
      amount: 120,
      unallocatedAmount: 0,
    });
    expect(persistedBill).toMatchObject({
      totalAmount: 100,
      paidAmount: 80,
      status: BillStatus.PARTIAL,
    });
    expect(
      allocations.map((allocation) => allocation.amount).sort((a, b) => a - b),
    ).toEqual([-20, 100]);

    // 选择独立业务月，同时覆盖第 1001 笔和上海月界两侧。
    const summaryMonth = '2090-02';
    const monthlyPayments = Array.from({ length: 1001 }, () => ({
      leaseId: lease.id,
      recordedById: operatorId,
      method: PaymentMethod.BANK_TRANSFER,
      amount: 1,
      paidAt: new Date('2090-01-31T16:00:00Z'),
    }));
    await dataSource.getRepository(Payment).insert([
      ...monthlyPayments,
      { ...monthlyPayments[0], amount: -5 },
      {
        ...monthlyPayments[0],
        amount: 99,
        paidAt: new Date('2090-02-28T16:00:00Z'),
      },
    ]);
    // 原收款在二月，部分退款跨过上海三月月界，负向付款流水只扣一次。
    await dataSource.getRepository(Payment).update(payment.id, {
      paidAt: new Date('2090-02-01T00:00:00Z'),
    });
    await dataSource.getRepository(PaymentRefund).update(refund.id, {
      refundedAt: new Date('2090-02-28T15:59:59Z'),
    });
    const laterRefund = await app
      .get(PaymentsService)
      .recordPaymentRefund(payment.id, operatorId, {
        requestId: randomUUID(),
        amount: 10,
        method: PaymentMethod.CASH,
      });
    await dataSource.getRepository(PaymentRefund).update(laterRefund.id, {
      refundedAt: new Date('2090-02-28T16:00:00Z'),
    });
    expect(await app.get(PaymentsService).monthSummary('2090-03')).toEqual({
      amount: 89,
    });
    expect(await app.get(PaymentsService).monthSummary(summaryMonth)).toEqual({
      amount: 1076,
    });

    await dataSource.query(
      `INSERT INTO payments ("leaseId","recordedById",method,amount,"paidAt") SELECT $1,$2,'CASH',1,'2090-01-01' FROM generate_series(1,20001)`,
      [lease.id, operatorId],
    );
    const flows = (from: string, to: string, page = 1) =>
      request(app.getHttpServer())
        .get('/api/v1/staff/ledger/flows')
        .set(headers)
        .query({ from, to, page, pageSize: 100 })
        .expect(200);
    const march = await flows('2090-03-01', '2090-03-31');
    expect(march.body.data).toMatchObject({
      total: 2,
      income: 99,
      expense: 10,
    });
    expect(march.body.data.items).toContainEqual(
      expect.objectContaining({ original: payment.id, amount: -10 }),
    );
    const member = await createMember(app, headers, ['apartment:view']);
    const filtered = () =>
      request(app.getHttpServer()).get('/api/v1/staff/ledger/flows').query({
        from: '2090-03-01',
        to: '2090-03-31',
        direction: '支出',
        kind: '原款退款',
        method: 'CASH',
        keyword: '101',
      });
    await filtered().set(member.headers).expect(403);
    expect((await filtered().set(headers).expect(200)).body.data).toMatchObject(
      { total: 1, income: 0, expense: 10 },
    );
    const jan = await flows('2090-01-01', '2090-01-31', 201);
    expect(jan.body.data).toMatchObject({
      total: 20001,
      income: 20001,
      expense: 0,
    });
    expect(jan.body.data.items).toHaveLength(1);
  });
});
