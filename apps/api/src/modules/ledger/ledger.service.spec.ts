import { DataSource } from 'typeorm';
import { Booking } from '../bookings/entities/booking.entity';
import { Apartment } from '../apartments/entities/apartment.entity';
import { Room, RoomStatus } from '../apartments/entities/room.entity';
import { BillCategory } from '../bills/entities/receivable.types';
import { Bill, BillSource, BillStatus } from '../bills/entities/bill.entity';
import { DepositTransactionType } from '../deposit-accounts/entities/deposit-transaction.entity';
import { LeaseStatus, RentCycle, Lease } from '../leases/entities/lease.entity';
import { ExpenseCategory } from '../expenses/entities/expense-item.entity';
import { Expense } from '../expenses/entities/expense.entity';
import { LandlordDepositTransactionType } from '../deposit-accounts/entities/landlord-deposit-transaction.entity';
import { LandlordDeposit } from '../deposit-accounts/entities/landlord-deposit.entity';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../master-leases/entities/master-lease.entity';
import { ExpenseEngineService } from '../expenses';
import { expectedLeaseAmounts } from './lease-projection';
import { LedgerService } from './ledger.service';

const utc = (value: string) => new Date(`${value}T00:00:00Z`);

/** 历史台账参考边界：不依赖当前房态、当前合同单价或押金冗余快照。 */
describe('LedgerService historical snapshots', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('同月换房、续租和拿房交接按上海当日或历史月末取有效合同', async () => {
    const room = { id: 'r1', apartmentId: 'a1', status: RoomStatus.OCCUPIED };
    const contract = {
      roomId: 'r1',
      apartmentId: 'a1',
      startDate: utc('2025-01-01'),
      endDate: utc('2025-01-31'),
      rentCycle: RentCycle.MONTHLY,
      rentAmount: 2000,
      terminatedAt: new Date('2025-01-15T16:00:00Z'),
    };
    const successor = {
      ...contract,
      startDate: utc('2025-01-16'),
      terminatedAt: null,
      rentAmount: 2200,
    };
    const rows = new Map<unknown, unknown[]>([
      [Room, [room]],
      [Lease, [contract, successor]],
      [
        MasterLease,
        [
          { ...contract, rentAmount: 1000 },
          { ...successor, rentAmount: 2000 },
        ],
      ],
    ]);
    const service = new LedgerService(
      {
        getRepository: (entity: unknown) => ({
          findOne: () => Promise.resolve(room),
          find: () => Promise.resolve(rows.get(entity) ?? []),
        }),
        query: (sql: string) =>
          Promise.resolve(
            sql.includes('receipts WHERE') ? [{ received: '550.00' }] : [],
          ),
      } as unknown as DataSource,
      {
        resolveBillingOrigin: () => utc('2025-02-01'),
      } as unknown as ExpenseEngineService,
    );
    jest.useFakeTimers();
    const snapshot = () => service.roomPeriod(room.id, '2025-01');
    jest.setSystemTime(new Date('2025-01-15T15:59:59Z'));
    expect(await snapshot()).toMatchObject({
      received: 550,
      remaining: 0,
      effectiveLeaseCount: 1,
      rentCoverage: 2,
    });
    jest.setSystemTime(new Date('2025-01-15T16:00:00Z'));
    expect(await snapshot()).toMatchObject({
      effectiveLeaseCount: 1,
      rentCoverage: 1.1,
    });
    jest.setSystemTime(utc('2025-02-10'));
    expect(await snapshot()).toMatchObject({
      effectiveLeaseCount: 1,
      rentCoverage: 1.1,
    });
    successor.endDate = utc('2025-01-30');
    expect(await snapshot()).toMatchObject({
      effectiveLeaseCount: 0,
      rentCoverage: 0,
    });
  });

  it('保留核销原收入、单列损失，并按合同区间/条目/流水重建历史月', async () => {
    const periodBill = {
      id: 'b1',
      billingCycleStart: utc('2025-01-01'),
      billingDate: utc('2025-01-01'),
      source: BillSource.PERIODIC,
      status: BillStatus.WRITTEN_OFF,
      totalAmount: 1000,
      paidAmount: 200,
      lease: { roomId: 'r1', importHandover: null },
      category: BillCategory.RENT,
      name: '房租',
      periodStart: utc('2025-01-01'),
      periodEnd: utc('2025-01-31'),
    };
    const historicalLease = {
      id: 'l1',
      roomId: 'r1',
      startDate: utc('2025-01-01'),
      endDate: utc('2025-03-31'),
      status: LeaseStatus.TERMINATED,
      rentCycle: RentCycle.QUARTERLY,
      rentAmount: 3000,
      importHandover: null,
    };
    const currentLeaseOutsidePeriod = {
      ...historicalLease,
      id: 'l2',
      startDate: utc('2026-01-01'),
      endDate: null,
      status: LeaseStatus.ACTIVE,
      rentAmount: 99999,
    };
    const masterLease = {
      id: 'ml1',
      apartmentId: 'a1',
      startDate: utc('2025-01-01'),
      endDate: utc('2025-12-31'),
      status: MasterLeaseStatus.TERMINATED,
      rentCycle: RentCycle.YEARLY,
      rentAmount: 12000,
    };
    const expense = {
      masterLeaseId: 'ml1',
      billingDate: utc('2025-02-01'),
      totalAmount: 500,
      items: [
        {
          category: ExpenseCategory.UTILITY,
          amount: 80,
          periodStart: utc('2025-01-01'),
          periodEnd: utc('2025-01-31'),
        },
      ],
    };
    const tenantTransactions = [
      { type: DepositTransactionType.CHARGE, amount: 1000 },
      { type: DepositTransactionType.REFUND, amount: 100 },
    ];
    const landlordDeposit = {
      masterLeaseId: 'ml1',
      paidAmount: 0,
      refundedAmount: 10000,
      deductedAmount: 0,
      transactions: [
        {
          type: LandlordDepositTransactionType.PAY,
          amount: 500,
          paidAt: utc('2025-01-02'),
        },
        {
          type: LandlordDepositTransactionType.RECOVER,
          amount: 50,
          paidAt: utc('2025-01-20'),
        },
        {
          type: LandlordDepositTransactionType.RECOVER,
          amount: 450,
          paidAt: new Date('2025-02-01T00:00:00+08:00'),
        },
      ],
    };
    const room = {
      id: 'r1',
      apartmentId: 'a1',
      status: RoomStatus.VACANT,
      createdAt: utc('2024-01-01'),
    };
    const repos = new Map<unknown, unknown>([
      [
        Apartment,
        { findOne: jest.fn().mockResolvedValue({ id: 'a1' }), find: jest.fn() },
      ],
      [
        Room,
        {
          find: jest.fn().mockResolvedValue([room]),
          findOne: jest.fn().mockResolvedValue(room),
        },
      ],
      [
        Lease,
        {
          find: jest
            .fn()
            .mockResolvedValue([historicalLease, currentLeaseOutsidePeriod]),
        },
      ],
      [Booking, { find: jest.fn().mockResolvedValue([]) }],
      [MasterLease, { find: jest.fn().mockResolvedValue([masterLease]) }],
      [
        Bill,
        {
          find: jest.fn().mockResolvedValue([
            { ...periodBill, totalAmount: 900 },
            {
              ...periodBill,
              id: 'b2',
              category: BillCategory.UTILITY,
              name: '水费',
              totalAmount: 100,
              paidAmount: 100,
            },
          ]),
        },
      ],
      [Expense, { find: jest.fn().mockResolvedValue([expense]) }],
      [
        LandlordDeposit,
        { find: jest.fn().mockResolvedValue([landlordDeposit]) },
      ],
    ]);
    const service = new LedgerService(
      {
        query: jest.fn((sql: string) => {
          if (sql.includes('FROM deposit_transactions'))
            return tenantTransactions.map((t) => ({ ...t, apartmentId: 'a1' }));
          if (sql.includes('room_operating_history'))
            return [{ apartmentId: 'a1', day: '2025-01-01', status: null }];
          return [
            {
              apartmentId: 'a1',
              received: '0',
              paid: '0',
              remaining: '0',
              billReceivable: '0',
              billReceived: '0',
              billPayable: '0',
              billPaid: '0',
            },
          ];
        }),
        getRepository: (entity: unknown) => repos.get(entity),
      } as unknown as DataSource,
      {
        resolveBillingOrigin: (lease) => lease.startDate,
        nextBillingDate: (_lease, date) =>
          new Date(
            Date.UTC(
              date.getUTCFullYear(),
              date.getUTCMonth() + 1,
              date.getUTCDate(),
            ),
          ),
        calculateRentAmount: () => 0,
        rentAmountOn: () => 0,
      } as unknown as ExpenseEngineService,
    );

    const result = await service.apartmentPeriod('a1', '2025-01');

    expect(result).toMatchObject({
      receivable: 1000,
      writeOffLoss: 700,
      payable: 80,
      grossProfit: 220,
      utilityDiff: 20,
      rentCoverage: 1,
      occupancy: null,
      vacancyCost: null,
      totalRoomCount: 1,
      occupiedRoomCount: 0,
      effectiveLeaseCount: 1,
      tenantDepositNet: 900,
      landlordDepositNet: 450,
      depositNetPosition: 450,
    });

    room.status = RoomStatus.EXITED;
    const afterExit = await service.apartmentPeriod('a1', '2025-01');
    const roomAfterExit = await service.roomPeriod('r1', '2025-01');
    expect(roomAfterExit.receivable).toBe(result.receivable);
    expect(afterExit).toMatchObject({
      receivable: result.receivable,
      writeOffLoss: result.writeOffLoss,
      utilityDiff: result.utilityDiff,
      grossProfit: result.grossProfit,
    });
  });
});

/** 所有附加费使用同一计划与账期补齐规则。 */
describe('LedgerService 附加费计划', () => {
  const lease = Object.assign(new Lease(), {
    id: 'fee-lease',
    startDate: utc('2026-01-01'),
    endDate: utc('2026-12-31'),
    status: LeaseStatus.ACTIVE,
    rentCycle: RentCycle.MONTHLY,
    paymentDay: 31,
    rentAmount: 1000,
    fees: [
      { name: '管理费', amount: 50 },
      { name: '网费', amount: 30 },
      { name: '其他费用', amount: 20 },
    ],
  });
  it('复用同一出账日时，各约的已出账租金、单价和费用仍独立，到期合同不补算', () => {
    const other = Object.assign(new Lease(), lease, {
      id: 'other',
      rentAmount: 1750,
      fees: [{ name: '网费', amount: 45 }],
    });
    const ended = Object.assign(new Lease(), lease, {
      id: 'ended',
      endDate: utc('2026-04-30'),
    });
    const issued = Object.assign(new Bill(), {
      leaseId: lease.id,
      name: '房租',
      category: BillCategory.RENT,
      periodStart: utc('2026-05-01'),
      status: BillStatus.PAID,
    });
    for (const contracts of [
      [lease, other, ended],
      [ended, other, lease],
    ]) {
      expect(
        expectedLeaseAmounts(
          contracts,
          [issued],
          utc('2026-05-01'),
          utc('2026-06-01'),
        ),
      ).toEqual({ rent: 1750, feeIncome: 145 });
    }
  });
  it('未出账计划包含管理费、网费及其他附加费', () => {
    expect(
      expectedLeaseAmounts([lease], [], utc('2026-05-01'), utc('2026-06-01')),
    ).toEqual({ rent: 1000, feeIncome: 100 });
  });
  it('季度交租日为 31 日、逢短月时，当期预计只计入二月', () => {
    const quarterly = Object.assign(new Lease(), lease, {
      startDate: utc('2025-11-30'),
      rentCycle: RentCycle.QUARTERLY,
    });
    expect(
      expectedLeaseAmounts(
        [quarterly],
        [],
        utc('2026-02-01'),
        utc('2026-03-01'),
      ),
    ).toEqual({ rent: 1000, feeIncome: 100 });
    expect(
      expectedLeaseAmounts(
        [quarterly],
        [],
        utc('2026-03-01'),
        utc('2026-04-01'),
      ),
    ).toEqual({ rent: 0, feeIncome: 0 });
  });
  it('已有费用条目只补缺项，避免重复计入已出账附加费', () => {
    const bill = Object.assign(new Bill(), {
      leaseId: lease.id,
      status: BillStatus.UNPAID,
      name: '网费',
      category: BillCategory.FEE,
      totalAmount: 30,
      periodStart: utc('2026-05-01'),
    });
    expect(
      expectedLeaseAmounts(
        [lease],
        [bill],
        utc('2026-05-01'),
        utc('2026-06-01'),
      ),
    ).toEqual({ rent: 1000, feeIncome: 70 });
  });
});
