import {
  createMember,
  createTestApp,
  createUser,
  enterFixture,
  nextPhone,
  switchToNewApartment,
} from './helpers';
import { AcceptWorkOrderService } from '../src/modules/accounting/accept-work-order.service';
import { BadRequestException, INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import {
  Room,
  RoomStatus,
} from '../src/modules/apartments/entities/room.entity';
import { PaymentMethod } from '../src/shared/payment-method.enum';
import { Payment } from '../src/modules/bills/entities/payment.entity';
import {
  Checkout,
  CheckoutStatus,
} from '../src/modules/inspections/entities/checkout.entity';
import {
  Settlement,
  SettlementStatus,
} from '../src/modules/checkouts/entities/settlement.entity';
import { CHECKOUT_ALL_ACCESS } from '../src/modules/checkouts/services/checkout-access';
import { CheckoutVoidService } from '../src/modules/checkouts/services/checkout-void.service';
import { Disbursement } from '../src/modules/expenses/entities/disbursement.entity';
import {
  Expense,
  ExpenseSource,
  ExpenseStatus,
} from '../src/modules/expenses/entities/expense.entity';
import { ExpensePaymentsService } from '../src/modules/expenses/services/expense-payments.service';
import { ManualExpensesService } from '../src/modules/expenses/services/manual-expenses.service';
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
import { User } from '../src/modules/identity/entities/user.entity';
import {
  WorkOrder,
  WorkOrderStatus,
  WorkOrderType,
} from '../src/modules/work-orders/entities/work-order.entity';
import { WorkOrdersService } from '../src/modules/work-orders/work-orders.service';

const date = (value: string) => new Date(`${value}T00:00:00Z`);

describe('Business state machine with PostgreSQL (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let operatorId: string;
  let headers: Record<string, string>;

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    const account = await createUser(app, 'owner');
    operatorId = account.userId;
    headers = account.headers;
  });

  afterAll(async () => {
    await app.close();
  });

  /** 创建互不共享的真实房源、拿房合同和租客，避免用例间唯一索引互相干扰。 */
  async function createPropertyFixture(roomStatus = RoomStatus.VACANT) {
    const apartment = { id: await switchToNewApartment(app, headers) };
    const landlord = await dataSource.getRepository(Landlord).save({
      name: '状态机测试房东',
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
      status: roomStatus,
      managedAt: new Date(),
    });
    const tenant = await dataSource.getRepository(Tenant).save({
      name: '状态机测试租客',
      phone: nextPhone(),
    });
    return { apartment, masterLease, room, tenant };
  }

  async function createLease(
    fixture: Awaited<ReturnType<typeof createPropertyFixture>>,
    status: LeaseStatus,
  ) {
    return dataSource.getRepository(Lease).save({
      ref: `E2E-${randomUUID()}`,
      roomId: fixture.room.id,
      masterLeaseId: fixture.masterLease.id,
      tenantId: fixture.tenant.id,
      startDate: date('2026-01-01'),
      endDate: date('2099-12-31'),
      autoRenew: false,
      rentAmount: 1000,
      rentCycle: RentCycle.MONTHLY,
      depositAmount: 0,
      waterUnitPrice: 4,
      powerUnitPrice: 0.8,
      status,
      terminatedAt: [LeaseStatus.TERMINATED].includes(status)
        ? new Date()
        : null,
    });
  }

  /** 创建一张已结算但无现金流的退租单及其快照。 */
  async function createSettledCheckout(leaseId: string) {
    const checkout = await dataSource.getRepository(Checkout).save({
      leaseId,
      status: CheckoutStatus.SETTLED,
      terminateDate: date('2026-11-09'),
    });
    const settlement = await dataSource.getRepository(Settlement).save({
      checkoutId: checkout.id,
      leaseId,
      status: SettlementStatus.SETTLED,
      isEarly: false,
    });
    return { checkout, settlement };
  }

  it('按公寓筛选收付款流水，并在筛选后统计总数和分页', async () => {
    enterFixture(app, headers);
    const fixture = await createPropertyFixture();
    const paidAt = date('2026-11-16');
    const method = PaymentMethod.BANK_TRANSFER;
    const expenseRepository = dataSource.getRepository(Expense);
    for (const property of [fixture]) {
      const lease = await createLease(property, LeaseStatus.ACTIVE);
      await dataSource.getRepository(Payment).save({
        leaseId: lease.id,
        recordedById: operatorId,
        amount: 100,
        method,
        paidAt,
      });
      const expenses = await expenseRepository.save(
        expenseRepository.create([
          {
            source: ExpenseSource.CONTRACT,
            masterLeaseId: property.masterLease.id,
            totalAmount: 100,
            billingDate: paidAt,
            periodStart: paidAt,
            dueDate: paidAt,
          },
          {
            source: ExpenseSource.MANUAL,
            apartmentId: property.apartment.id,
            expenseCategory: '维修',
            expenseType: '维修维护',
            occurredDate: paidAt,
            totalAmount: 100,
            billingDate: paidAt,
            periodStart: paidAt,
            dueDate: paidAt,
          },
        ]),
      );
      await dataSource.getRepository(Disbursement).save(
        expenses.map((expense) => ({
          expenseId: expense.id,
          paidById: operatorId,
          amount: 100,
          method,
          paidAt,
        })),
      );
    }

    const client = request(app.getHttpServer());
    const query = {
      apartmentId: fixture.apartment.id,
      method,
      paidFrom: '2026-11-16',
      paidTo: '2026-11-16',
      pageSize: 1,
    };
    const disbursementCases = [
      { filters: {}, total: 2 },
      { filters: { apartmentId: query.apartmentId }, total: 2 },
      { filters: { method }, total: 2 },
      { filters: { paidFrom: query.paidFrom, paidTo: query.paidTo }, total: 2 },
    ];
    for (const { filters, total } of disbursementCases) {
      const response = await client
        .get('/api/v1/staff/disbursements')
        .set(headers)
        .query(filters)
        .expect(200);
      expect(response.body.data.total).toBe(total);
    }
    const payments = await client
      .get('/api/v1/staff/payments')
      .set(headers)
      .query(query)
      .expect(200);
    expect(payments.body.data).toMatchObject({
      total: 1,
      items: [{ lease: { room: { apartmentId: fixture.apartment.id } } }],
    });
    const sources: ExpenseSource[] = [];
    for (const page of [1, 2]) {
      const disbursements = await client
        .get('/api/v1/staff/disbursements')
        .set(headers)
        .query({ ...query, page })
        .expect(200);
      expect(disbursements.body.data.total).toBe(2);
      expect(disbursements.body.data.items).toHaveLength(1);
      const { expense } = disbursements.body.data.items[0] as Disbursement;
      expect(expense.apartment?.id ?? expense.masterLease?.apartmentId).toBe(
        fixture.apartment.id,
      );
      sources.push(expense.source);
    }
    expect(sources.sort()).toEqual([
      ExpenseSource.CONTRACT,
      ExpenseSource.MANUAL,
    ]);
  });

  it('期初部分已付在继续付款和刷新后保留，最终金额与 PAID 正确', async () => {
    enterFixture(app, headers);
    const fixture = await createPropertyFixture();
    const expense = await dataSource.transaction((manager) =>
      app.get(ManualExpensesService).createOpeningPayable(
        {
          masterLeaseId: fixture.masterLease.id,
          apartmentId: fixture.apartment.id,
          billType: '租赁费用',
          period: date('2026-10-01'),
          dueDate: date('2026-10-10'),
          amount: 1000,
          settledAmount: 300,
          operatorId,
        },
        manager,
      ),
    );
    const payments = app.get(ExpensePaymentsService);

    await payments.recordExpensePayment(expense.id, operatorId, {
      amount: 250,
      method: PaymentMethod.BANK_TRANSFER,
    });
    await payments.refreshExpenseTotals(expense.id);

    let persisted = await dataSource
      .getRepository(Expense)
      .findOneByOrFail({ id: expense.id });
    expect(persisted).toMatchObject({
      totalAmount: 1000,
      openingPaidAmount: 300,
      paidAmount: 550,
      status: ExpenseStatus.UNPAID,
    });

    await payments.recordExpensePayment(expense.id, operatorId, {
      amount: 450,
      method: PaymentMethod.BANK_TRANSFER,
    });
    await payments.refreshExpenseTotals(expense.id);
    persisted = await dataSource
      .getRepository(Expense)
      .findOneByOrFail({ id: expense.id });

    expect(persisted).toMatchObject({
      totalAmount: 1000,
      openingPaidAmount: 300,
      paidAmount: 1000,
      status: ExpenseStatus.PAID,
    });
    const cash = await dataSource.query(
      'SELECT COUNT(*)::int AS count, COALESCE(SUM("amount"), 0)::float AS amount FROM "disbursements" WHERE "expenseId" = $1',
      [expense.id],
    );
    expect(cash[0]).toEqual({ count: 2, amount: 700 });
  });

  it('登记退租意向后仍通过数据库唯一索引排除全部占用状态', async () => {
    enterFixture(app, headers);
    const fixture = await createPropertyFixture(RoomStatus.OCCUPIED);
    const lease = await createLease(fixture, LeaseStatus.ACTIVE);
    await dataSource.query(
      'INSERT INTO lease_checkout_plans ("leaseId","terminateDate") VALUES ($1,$2)',
      [lease.id, '2026-11-20'],
    );

    for (const status of [LeaseStatus.ACTIVE, LeaseStatus.EXPIRED]) {
      await expect(createLease(fixture, status)).rejects.toMatchObject({
        code: '23505',
        constraint: 'uq_leases_room_active',
      });
    }
    expect(
      await dataSource
        .getRepository(Lease)
        .countBy({ roomId: fixture.room.id }),
    ).toBe(1);
  });

  it('工单未完成时可流转，执行完成经验收后进入终态', async () => {
    enterFixture(app, headers);
    const fixture = await createPropertyFixture();
    const service = app.get(WorkOrdersService);
    const operator = await dataSource
      .getRepository(User)
      .findOneByOrFail({ id: operatorId });
    const assignee = {
      id: (await createMember(app, headers, 'operator')).userId,
    };
    const order = await service.create(
      {
        apartmentId: fixture.apartment.id,
        roomIds: [fixture.room.id],
        type: WorkOrderType.REPAIR,
        description: '统一流程测试',
        affectsRental: false,
        expectedCompletionAt: '2026-11-20T10:00:00.000Z',
      },
      operator,
    );
    expect(order).toMatchObject({
      status: WorkOrderStatus.IN_PROGRESS,
      assigneeId: operatorId,
    });

    const assigned = await service.create(
      {
        apartmentId: fixture.apartment.id,
        roomIds: [fixture.room.id],
        type: WorkOrderType.REPAIR,
        description: '初始派工',
        affectsRental: false,
        expectedCompletionAt: '2026-11-20T10:00:00.000Z',
        assigneeId: assignee.id,
      },
      operator,
    );
    expect(assigned.assigneeId).toEqual(assignee.id);
    expect(assigned.assignments).toHaveLength(1);
    await service.transfer(order.id, assignee.id);
    await service.complete(order.id, { cost: 0 });
    expect(
      await dataSource
        .getRepository(WorkOrder)
        .findOneByOrFail({ id: order.id }),
    ).toMatchObject({
      status: WorkOrderStatus.PENDING_ACCEPTANCE,
      assigneeId: assignee.id,
    });

    await app.get(AcceptWorkOrderService).accept(order.id, operatorId);
    await expect(service.transfer(order.id, operatorId)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      service.complete(order.id, { cost: 0 }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('房间无法恢复在租时，作废回滚租约、房态和单据', async () => {
    enterFixture(app, headers);
    const fixture = await createPropertyFixture(RoomStatus.OCCUPIED);
    const lease = await createLease(fixture, LeaseStatus.TERMINATED);
    const { checkout, settlement } = await createSettledCheckout(lease.id);

    await expect(
      app
        .get(CheckoutVoidService)
        .void(
          checkout.id,
          '不可恢复状态回滚测试',
          operatorId,
          CHECKOUT_ALL_ACCESS,
        ),
    ).rejects.toThrow('房间已被重新使用');

    expect(
      await dataSource.getRepository(Lease).findOneByOrFail({ id: lease.id }),
    ).toMatchObject({
      status: LeaseStatus.TERMINATED,
      terminatedAt: expect.any(Date),
    });
    expect(
      await dataSource
        .getRepository(Room)
        .findOneByOrFail({ id: fixture.room.id }),
    ).toMatchObject({ status: RoomStatus.OCCUPIED });
    expect(
      await dataSource
        .getRepository(Checkout)
        .findOneByOrFail({ id: checkout.id }),
    ).toMatchObject({ status: CheckoutStatus.SETTLED });
    expect(
      await dataSource
        .getRepository(Settlement)
        .findOneByOrFail({ id: settlement.id }),
    ).toMatchObject({ status: SettlementStatus.SETTLED, voidedAt: null });
  });
});
