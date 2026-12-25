import { InspectionQueryService } from '../../inspections';
import { LeaseCheckoutPlansService, LeaseLifecycleService } from '../../leases';
import { KeyDepositsService, DepositService } from '../../deposit-accounts';
import { WorkOrderAvailabilityService } from '../../work-orders';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import {
  ApartmentManagementService,
  MasterLeaseLifecycleService,
} from '../../master-leases';
import { RoomLifecycleService } from '../../rental-properties';
import { Room } from '../../apartments/entities/room.entity';
import { Bill, BillStatus } from '../../bills/entities/bill.entity';
import {
  BillingEngineService,
  PaymentsService,
  SettlementBillService,
} from '../../bills';
import { DepositTransaction } from '../../deposit-accounts/entities/deposit-transaction.entity';
import { Lease } from '../../leases/entities/lease.entity';
import { MasterLease } from '../../master-leases/entities/master-lease.entity';
import { LandlordDepositTransaction } from '../../deposit-accounts/entities/landlord-deposit-transaction.entity';
import { Disbursement } from '../../expenses/entities/disbursement.entity';
import { Payment } from '../../bills/entities/payment.entity';
import { PaymentAllocation } from '../../bills/entities/payment-allocation.entity';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { AuditService } from '../../audit';
import { CheckoutService } from '../checkout.service';
import { Checkout } from '../../inspections/entities/checkout.entity';
import { Settlement } from '../entities/settlement.entity';
import { CheckoutQueryService } from '../services/checkout-query.service';
import { CheckoutVoidService } from '../services/checkout-void.service';
import { DepositSettlementService } from '../services/deposit-settlement.service';
import { LeaseCheckoutService } from '../services/lease-checkout.service';
import { RentSettlementService } from '../services/rent-settlement.service';
import type { SettlementItemsResult } from '../services/checkout-settlement.types';
import { RentSettlementMode } from '../../../shared/rent-settlement-mode';

export type RepoMock = {
  find: jest.Mock;
  findBy: jest.Mock;
  findOne: jest.Mock;
  findOneOrFail: jest.Mock;
  findOneByOrFail: jest.Mock;
  findAndCount: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
  update: jest.Mock;
  delete: jest.Mock;
  createQueryBuilder: jest.Mock;
};

export type QueryBuilderMock = {
  where: jest.Mock;
  distinctOn: jest.Mock;
  addOrderBy: jest.Mock;
  orderBy: jest.Mock;
  getMany: jest.Mock;
};

/** UTC 零点日期（与业务账期日口径一致） */
export const utc = (value: string) => new Date(`${value}T00:00:00Z`);

const createQueryBuilderMock = (): QueryBuilderMock => {
  const builder = {
    where: jest.fn(),
    orderBy: jest.fn(),
    addOrderBy: jest.fn().mockReturnThis(),
    distinctOn: jest.fn().mockReturnThis(),
    getMany: jest.fn().mockResolvedValue([]),
  };
  builder.where.mockReturnValue(builder);
  builder.orderBy.mockReturnValue(builder);
  return builder;
};

export const createRepoMock = (idPrefix: string): RepoMock => {
  let seq = 0;
  return {
    find: jest.fn(),
    findBy: jest.fn().mockResolvedValue([]),
    findOne: jest.fn(),
    findOneOrFail: jest.fn((criteria: { id?: string }) =>
      Promise.resolve({
        id: criteria?.id ?? `${idPrefix}-found`,
        totalAmount: 0,
        status: 'UNPAID',
      }),
    ),
    findOneByOrFail: jest.fn((criteria: { id?: string }) =>
      Promise.resolve({
        id: criteria?.id ?? `${idPrefix}-found`,
        totalAmount: 0,
        status: 'UNPAID',
      }),
    ),
    findAndCount: jest.fn(),
    create: jest.fn((data: Record<string, unknown>) => data),
    save: jest.fn(
      (
        data: Record<string, unknown> | Array<Record<string, unknown>>,
      ): Record<string, unknown> | Array<Record<string, unknown>> =>
        Array.isArray(data)
          ? data.map((item) => ({ id: `${idPrefix}${++seq}`, ...item }))
          : { id: `${idPrefix}${++seq}`, ...data },
    ),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
    delete: jest.fn(),
    createQueryBuilder: jest.fn(createQueryBuilderMock),
  };
};

export type CheckoutTestHarness = {
  query: jest.Mock;
  services: {
    checkout: CheckoutService;
    queries: CheckoutQueryService;
    plans: LeaseCheckoutPlansService;
    leaseCheckout: LeaseCheckoutService;
    voids: CheckoutVoidService;
    depositSettlement: DepositSettlementService;
  };
  repos: {
    checkout: RepoMock;
    settlement: RepoMock;
    lease: RepoMock;
    room: RepoMock;
    bill: RepoMock;
    depositTransaction: RepoMock;
    masterLease: RepoMock;
    payment: RepoMock;
    disbursement: RepoMock;
    landlordDepositTransaction: RepoMock;
  };
  settlementQueryBuilder: QueryBuilderMock;
  rentSettlement: { buildSettlementItems: jest.Mock };
  depositService: {
    findByLeaseId: jest.Mock;
    nonBillChargeTotal: jest.Mock;
    syncChargeFromBill: jest.Mock;
    recordTransaction: jest.Mock;
    refundForCheckout: jest.Mock;
    remove: jest.Mock;
  };
  paymentsService: {
    refreshBillTotals: jest.Mock;
    recordLeasePayment: jest.Mock;
    refundSettlement: jest.Mock;
  };
  apartmentsService: {
    restore: jest.Mock;
  };
  outbox: { record: jest.Mock };
  manager: EntityManager;
};

/**
 * checkouts 各服务共用的测试装配：真实服务 + 仓库/跨域服务 mock。
 * 子服务按职责拆分后仍共享同一事务 mock（getRepository 映射到同一组仓库）。
 */
export async function createCheckoutTestHarness(): Promise<CheckoutTestHarness> {
  const repos = {
    checkout: createRepoMock('c'),
    settlement: createRepoMock('s'),
    lease: createRepoMock('l'),
    room: createRepoMock('r'),
    bill: createRepoMock('b'),
    depositTransaction: createRepoMock('tx'),
    masterLease: createRepoMock('ml'),
    payment: createRepoMock('p'),
    disbursement: createRepoMock('d'),
    landlordDepositTransaction: createRepoMock('ldt'),
  };
  // 缺省无未收周期账单（sumUnpaidPeriodic 查询）
  repos.bill.find.mockResolvedValue([]);
  const savedBills = new Map<string, Bill>();
  const originalSave = repos.bill.save.getMockImplementation()!;
  repos.bill.save.mockImplementation((input) => {
    const bill = originalSave(input) as Bill;
    savedBills.set(bill.id, bill);
    return bill;
  });
  repos.bill.update.mockImplementation((id: string, patch: Partial<Bill>) => {
    const bill = savedBills.get(id);
    if (bill) Object.assign(bill, patch);
    return Promise.resolve({ affected: 1 });
  });
  repos.bill.findBy.mockImplementation(({ id }: { id?: { value: string[] } }) =>
    Promise.resolve(
      id?.value.flatMap((key) => savedBills.get(key) ?? []) ?? [],
    ),
  );
  const settlementQueryBuilder = createQueryBuilderMock();
  repos.settlement.createQueryBuilder.mockReturnValue(settlementQueryBuilder);

  const rentSettlement = {
    buildSettlementItems: jest.fn().mockResolvedValue(emptyRentResult()),
  };
  const depositService = {
    findByLeaseId: jest.fn().mockResolvedValue([]),
    nonBillChargeTotal: jest.fn().mockResolvedValue(0),
    syncChargeFromBill: jest.fn(),
    recordTransaction: jest.fn(),
    refundForCheckout: jest.fn(),
    remove: jest.fn(),
  };
  const paymentsService = {
    refreshBillTotals: jest.fn((id: string) => {
      const bill = savedBills.get(id);
      if (bill) {
        bill.paidAmount = bill.settlementOffsetAmount ?? 0;
        bill.status =
          bill.paidAmount === bill.totalAmount
            ? BillStatus.PAID
            : BillStatus.UNPAID;
      }
      return Promise.resolve();
    }),
    recordLeasePayment: jest.fn(
      (_leaseId, _userId, _input, _manager, ids: string[]) => {
        for (const id of ids) {
          const bill = savedBills.get(id);
          if (bill && bill.totalAmount! > bill.paidAmount)
            Object.assign(bill, {
              paidAmount: bill.totalAmount,
              status: BillStatus.PAID,
            });
        }
        return Promise.resolve([{ id: 'payment-1' }]);
      },
    ),
    refundSettlement: jest.fn((_manager, _leaseId, ids: string[]) => {
      for (const id of ids) {
        const bill = savedBills.get(id);
        if (bill)
          Object.assign(bill, {
            paidAmount: bill.totalAmount,
            status: BillStatus.PAID,
          });
      }
      return Promise.resolve({ id: 'refund-1' });
    }),
  };
  const apartmentsService = {
    restore: jest.fn(),
  };
  const outbox = { record: jest.fn() };

  const repoMap = new Map<unknown, RepoMock>([
    [Checkout, repos.checkout],
    [Settlement, repos.settlement],
    [Lease, repos.lease],
    [Room, repos.room],
    [Bill, repos.bill],

    [DepositTransaction, repos.depositTransaction],
    [MasterLease, repos.masterLease],
    [Payment, repos.payment],
    [PaymentAllocation, createRepoMock('pa')],
    [Disbursement, repos.disbursement],
    [LandlordDepositTransaction, repos.landlordDepositTransaction],
  ]);
  const getRepository = jest.fn((entity: unknown) => {
    const repo = repoMap.get(entity);
    if (!repo) throw new Error(`missing repo mock for ${String(entity)}`);
    return repo;
  });
  const query = jest.fn().mockResolvedValue([]);
  const manager = {
    getRepository,
    query,
  } as unknown as EntityManager;
  const dataSource = {
    getRepository,
    // 账单编号取号的咨询锁（allocateBillRef）
    query: jest.fn().mockResolvedValue([]),
    transaction: jest.fn((cb: (manager: EntityManager) => unknown) =>
      cb(manager),
    ),
  };

  const module = await Test.createTestingModule({
    providers: [
      {
        provide: WorkOrderAvailabilityService,
        useValue: {
          blockedRoomIds: jest.fn().mockResolvedValue([]),
          affectedApartmentIds: jest.fn().mockResolvedValue(new Set()),
        },
      },
      {
        provide: KeyDepositsService,
        useValue: { prepareCheckout: jest.fn(), reverseCheckout: jest.fn() },
      },
      CheckoutService,
      InspectionQueryService,
      CheckoutQueryService,
      LeaseCheckoutPlansService,
      LeaseCheckoutService,
      CheckoutVoidService,
      DepositSettlementService,
      RoomLifecycleService,
      SettlementBillService,
      LeaseLifecycleService,
      MasterLeaseLifecycleService,
      { provide: getRepositoryToken(Room), useValue: repos.room },
      { provide: getRepositoryToken(Lease), useValue: repos.lease },
      { provide: RentSettlementService, useValue: rentSettlement },
      { provide: DataSource, useValue: dataSource },
      { provide: BillingEngineService, useValue: { billUpTo: jest.fn() } },
      { provide: PaymentsService, useValue: paymentsService },
      { provide: DepositService, useValue: depositService },
      { provide: ApartmentManagementService, useValue: apartmentsService },
      { provide: OutboxPublisher, useValue: outbox },
      { provide: AuditService, useValue: { record: jest.fn() } },
    ],
  }).compile();

  return {
    services: {
      checkout: module.get(CheckoutService),
      queries: module.get(CheckoutQueryService),
      plans: module.get(LeaseCheckoutPlansService),
      leaseCheckout: module.get(LeaseCheckoutService),
      voids: module.get(CheckoutVoidService),
      depositSettlement: module.get(DepositSettlementService),
    },
    repos,
    settlementQueryBuilder,
    query,
    rentSettlement,
    depositService,
    paymentsService,
    apartmentsService,
    outbox,
    manager,
  };
}

/** 租金结算服务的缺省结果：无租金/水电调整 */
export function emptyRentResult(
  overrides: Record<string, unknown> = {},
): SettlementItemsResult {
  return {
    rentItems: [],
    utilityItems: [],
    rentAdjustmentAmount: 0,
    utilityAmount: 0,
    rentSettlementMode: RentSettlementMode.MONTHLY,
    dailyRent: null,
    dailyRentStartDate: null,
    dailyRentDays: 0,
    ...overrides,
  };
}

/** 测试用租约：默认 2025-01-01 起租、2025-06-30 到期、月租与房租押金 3000 */
export function buildLease(overrides: Partial<Lease> = {}): Lease {
  return {
    id: 'l1',
    roomId: 'r1',
    tenantId: 't1',
    startDate: utc('2025-01-01'),
    endDate: utc('2025-06-30'),
    rentAmount: 3000,
    depositAmount: 3000,
    rentCycle: 'MONTHLY',
    waterUnitPrice: 4,
    powerUnitPrice: 0.8,
    status: 'ACTIVE',
    ...overrides,
  } as Lease;
}
