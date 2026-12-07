import { ContractDepositBillsService } from './contract-deposit-bills.service';
import { BillDifferencesService } from './bill-differences.service';
import { LeaseChargesService } from './lease-charges.service';
import { BillingAttempt } from '../../../shared/database/billing-attempt.entity';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { Meter, MeterType } from '../../apartments/entities/meter.entity';
import { MetersService } from '../../apartments';
import {
  Deposit,
  DepositType,
} from '../../deposit-accounts/entities/deposit.entity';
import type { ImportHandover } from '../../leases/entities/import-handover';
import {
  LeaseFee,
  LeaseFeeCategory,
} from '../../leases/entities/lease-fee.entity';
import {
  Lease,
  LeaseStatus,
  RentCycle,
} from '../../leases/entities/lease.entity';
import { DepositService } from '../../deposit-accounts';
import { LeaseBillingCursorService, LeaseQueryService } from '../../leases';
import { BillingEngineService } from './billing-engine.service';
import { Bill, BillStatus } from '../entities/bill.entity';
import { BillCategory } from '../entities/receivable.types';
import { MeterReading } from '../../apartments/entities/meter-reading.entity';
import { PaymentsService } from './payments.service';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { SystemState } from '../../setup/entities/system-state.entity';

type RepoMock = {
  find: jest.Mock;
  findOne: jest.Mock;
  findOneBy: jest.Mock;
  findOneOrFail: jest.Mock;
  findOneByOrFail: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
  update: jest.Mock;
  delete: jest.Mock;
};

const createRepoMock = (): RepoMock => ({
  find: jest.fn(),
  findOne: jest.fn(),
  findOneBy: jest.fn(),
  findOneOrFail: jest.fn().mockResolvedValue({ initialValue: 0 }),
  findOneByOrFail: jest.fn().mockResolvedValue(null),
  create: jest.fn((data) => data),
  save: jest.fn((data) => Promise.resolve(data)),
  update: jest.fn(),
  delete: jest.fn(),
});

const utc = (value: string) => new Date(`${value}T00:00:00Z`);

describe('BillingEngineService', () => {
  let service: BillingEngineService;
  let billsRepo: RepoMock;
  let meterReadingsRepo: RepoMock;
  let leasesRepo: RepoMock;
  let paymentsService: { refreshBillTotals: jest.Mock };
  let leaseQueryService: { findById: jest.Mock; findActive: jest.Mock };
  let depositService: {
    create: jest.Mock;
    findByLeaseId: jest.Mock;
    linkToBill: jest.Mock;
  };
  let depositsRepo: RepoMock;
  let metersService: {
    findRoomMeter: jest.Mock;
    findOrCreateRoomMeter: jest.Mock;
  };
  let billSeq: number;

  const buildLease = (overrides: Partial<Lease> = {}): Lease =>
    ({
      id: 'l1',
      roomId: 'r1',
      tenantId: 't1',
      startDate: utc('2025-01-01'),
      endDate: utc('2025-12-31'),
      rentAmount: 1000,
      rentCycle: RentCycle.MONTHLY,
      waterUnitPrice: 5,
      powerUnitPrice: 1,
      status: LeaseStatus.ACTIVE,
      fees: [
        {
          id: 'f1',
          leaseId: 'l1',
          type: LeaseFeeCategory.MANAGEMENT,
          name: '管理费',
          amount: 50,
        } as LeaseFee,
      ],
      ...overrides,
    }) as Lease;

  beforeEach(async () => {
    billsRepo = createRepoMock();
    meterReadingsRepo = createRepoMock();
    // billUpTo 经它加悲观锁读租约（含 nextBillingDate）并回写游标
    leasesRepo = {
      ...createRepoMock(),
      findOne: jest.fn().mockResolvedValue(buildLease()),
    };
    paymentsService = { refreshBillTotals: jest.fn() };
    leaseQueryService = { findById: jest.fn(), findActive: jest.fn() };
    depositService = {
      create: jest.fn(
        ({
          leaseId,
          type,
          amount,
        }: {
          leaseId: string;
          type: DepositType;
          amount: number;
        }) =>
          Promise.resolve({
            id: `d-${type}`,
            leaseId,
            type,
            amount,
            paidAmount: 0,
            billId: null,
          }),
      ),
      findByLeaseId: jest.fn().mockResolvedValue([]),
      linkToBill: jest.fn(),
    };
    depositsRepo = createRepoMock();
    // 分表按类型解析：水表 mw1 / 电表 mp1（倍率 1）
    metersService = {
      findRoomMeter: jest.fn((_roomId: string, type: MeterType) =>
        Promise.resolve({
          id: type === MeterType.WATER ? 'mw1' : 'mp1',
          multiplier: 1,
        }),
      ),
      findOrCreateRoomMeter: jest.fn((_roomId, type: MeterType) =>
        Promise.resolve({
          id: type === MeterType.WATER ? 'mw1' : 'mp1',
          multiplier: 1,
        }),
      ),
    };
    billSeq = 0;
    billsRepo.save.mockImplementation((data) =>
      Promise.resolve({ id: `b${++billSeq}`, ...data }),
    );
    // 账单编号取号扫描在用编号，缺省视为无占用
    billsRepo.find.mockResolvedValue([]);
    const repoMap = new Map<unknown, RepoMock>([
      [Lease, leasesRepo],
      [
        BillingAttempt,
        {
          ...createRepoMock(),
          save: jest.fn((data) => Promise.resolve({ id: 'attempt', ...data })),
          createQueryBuilder: () => ({
            update: () => ({
              set: () => ({ where: () => ({ execute: jest.fn() }) }),
            }),
          }),
        } as unknown as RepoMock,
      ],
      [Bill, billsRepo],

      [MeterReading, meterReadingsRepo],
      [Deposit, depositsRepo],
      [Meter, createRepoMock()],
      [
        SystemState,
        {
          ...createRepoMock(),
          findOne: jest.fn().mockResolvedValue({ billingLeadDays: 7 }),
        },
      ],
    ]);
    const dataSource = {
      getRepository: jest.fn((entity) => repoMap.get(entity)),
      // 账单编号取号的咨询锁（allocateBillRef）
      query: jest.fn().mockResolvedValue([]),
      transaction: jest.fn((cb: (manager: unknown) => unknown) =>
        cb({
          getRepository: (entity: unknown) => repoMap.get(entity),
          query: jest.fn().mockResolvedValue([]),
        }),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BillingEngineService,
        { provide: ContractDepositBillsService, useValue: {} },
        { provide: BillDifferencesService, useValue: {} },
        {
          provide: LeaseChargesService,
          useValue: { generate: jest.fn().mockResolvedValue([]) },
        },
        { provide: DataSource, useValue: dataSource },
        { provide: PaymentsService, useValue: paymentsService },
        { provide: LeaseQueryService, useValue: leaseQueryService },
        { provide: DepositService, useValue: depositService },
        LeaseBillingCursorService,
        { provide: MetersService, useValue: metersService },
        { provide: OutboxPublisher, useValue: { record: jest.fn() } },
      ],
    }).compile();
    service = module.get(BillingEngineService);
  });

  describe('calculateBillingPeriods', () => {
    it('月付：预付当期整月，后付上一周期', () => {
      const periods = service.calculateBillingPeriods(
        buildLease(),
        utc('2025-03-01'),
      );
      expect(periods.prepaid).toEqual({
        start: utc('2025-03-01'),
        end: utc('2025-03-31'),
      });
      expect(periods.postpaid).toEqual({
        start: utc('2025-02-01'),
        end: utc('2025-02-28'),
      });
    });

    it('预付周期结束日不超过租约结束日', () => {
      const periods = service.calculateBillingPeriods(
        buildLease({ endDate: utc('2025-06-15') }),
        utc('2025-06-01'),
      );
      expect(periods.prepaid.end).toEqual(utc('2025-06-15'));
    });

    it('后付周期开始日不早于租约开始日', () => {
      const periods = service.calculateBillingPeriods(
        buildLease(),
        utc('2025-02-01'),
      );
      expect(periods.postpaid).toEqual({
        start: utc('2025-01-01'),
        end: utc('2025-01-31'),
      });
    });

    it('季付：周期长度为 3 个月', () => {
      const periods = service.calculateBillingPeriods(
        buildLease({ rentCycle: RentCycle.QUARTERLY }),
        utc('2025-04-01'),
      );
      expect(periods.prepaid).toEqual({
        start: utc('2025-04-01'),
        end: utc('2025-06-30'),
      });
      expect(periods.postpaid).toEqual({
        start: utc('2025-01-01'),
        end: utc('2025-03-31'),
      });
    });

    it('自动续租的不定期租约（endDate 为 null）不钳预付周期，按完整周期出账', () => {
      const periods = service.calculateBillingPeriods(
        buildLease({ endDate: null }),
        utc('2026-01-01'),
      );
      expect(periods.prepaid).toEqual({
        start: utc('2026-01-01'),
        end: utc('2026-01-31'),
      });
    });
  });

  describe('getBillingDatesThrough', () => {
    it('返回租约开始日至 min(today, 结束日) 的全部出账日', () => {
      const dates = service.getBillingDatesThrough(
        buildLease({ startDate: utc('2025-10-01') }),
        utc('2025-12-15'),
      );
      expect(dates).toEqual([
        utc('2025-10-01'),
        utc('2025-11-01'),
        utc('2025-12-01'),
      ]);
    });

    it('today 晚于租约结束日时以结束日为界', () => {
      const dates = service.getBillingDatesThrough(
        buildLease({
          startDate: utc('2025-11-01'),
          endDate: utc('2025-11-20'),
        }),
        utc('2025-12-15'),
      );
      expect(dates).toEqual([utc('2025-11-01')]);
    });

    it('自动续租的不定期租约（endDate 为 null）出账到今天为止', () => {
      const dates = service.getBillingDatesThrough(
        buildLease({ startDate: utc('2025-10-01'), endDate: null }),
        utc('2025-12-15'),
      );
      expect(dates).toEqual([
        utc('2025-10-01'),
        utc('2025-11-01'),
        utc('2025-12-01'),
      ]);
    });
  });

  describe('getPendingBillingDate', () => {
    it('返回出账游标指向的待出账日（已出账的周期日不再返回）', () => {
      const next = service.getPendingBillingDate(
        buildLease({
          startDate: utc('2025-01-01'),
          nextBillingDate: utc('2025-06-01'),
        }),
      );
      expect(next).toEqual(utc('2025-06-01'));
    });

    it('游标停在缺读数的出账日时原样返回，早于今天供逾期判断', () => {
      const next = service.getPendingBillingDate(
        buildLease({
          startDate: utc('2025-01-01'),
          nextBillingDate: utc('2025-03-01'),
        }),
      );
      expect(next).toEqual(utc('2025-03-01'));
    });

    it('游标为空时回落序列首日（与出账懒收养一致）', () => {
      const next = service.getPendingBillingDate(
        buildLease({ startDate: utc('2025-01-10') }),
      );
      expect(next).toEqual(utc('2025-01-10'));
    });

    it('导入租约游标为空时回落 rentFrom 起算的首个周期日', () => {
      const next = service.getPendingBillingDate(
        buildLease({
          startDate: utc('2025-01-01'),
          importHandover: {
            managementStatus: 'MANAGED',
            rentFrom: '2025-03-15',
          } as ImportHandover,
        }),
      );
      expect(next).toEqual(utc('2025-04-01'));
    });
  });

  describe('费用实例直接出账', () => {
    beforeEach(() => {
      billsRepo.findOneBy = jest.fn().mockResolvedValue(null);
    });

    it('首期租金和管理费各自开单，没有明细表或父账单', async () => {
      const result = await service.billUpTo('l1', {
        horizon: utc('2025-01-01'),
      });
      expect(result.billIds).toHaveLength(2);
      expect(billsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          category: BillCategory.RENT,
          name: '房租',
          totalAmount: 1000,
          confirmedAmount: 1000,
          periodStart: utc('2025-01-01'),
          periodEnd: utc('2025-01-31'),
          status: BillStatus.UNPAID,
        }),
      );
      expect(billsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          category: BillCategory.FEE,
          name: '管理费',
          totalAmount: 50,
        }),
      );
      for (const [bill] of billsRepo.save.mock.calls) {
        expect(bill).not.toHaveProperty('items');
        expect(bill).not.toHaveProperty('billId');
      }
    });

    it.each([
      [2024, 29],
      [2025, 28],
    ])(
      '%i 年一月三十一日起租：二月按月末出账，三月恢复三十一日，预付房租和后付水费首尾连续',
      async (year, febLastDay) => {
        const jan = utc(`${year}-01-31`);
        const feb = utc(`${year}-02-${febLastDay}`);
        const mar = utc(`${year}-03-31`);
        leasesRepo.findOne.mockResolvedValue(
          buildLease({
            startDate: jan,
            endDate: null,
            paymentDay: 31,
            nextBillingDate: feb,
          }),
        );
        await service.billUpTo('l1', { horizon: mar });
        const issued = billsRepo.save.mock.calls.map(([bill]) => bill as Bill);
        const rent = issued.filter(
          (bill) => bill.category === BillCategory.RENT,
        );
        expect(rent).toEqual([
          expect.objectContaining({
            dueDate: feb,
            periodStart: feb,
            periodEnd: utc(`${year}-03-30`),
            totalAmount: 1000,
          }),
          expect.objectContaining({
            dueDate: mar,
            periodStart: mar,
            periodEnd: utc(`${year}-04-29`),
            totalAmount: 1000,
          }),
        ]);
        expect(issued.filter((bill) => bill.name === '水费')).toEqual([
          expect.objectContaining({
            dueDate: feb,
            periodStart: jan,
            periodEnd: utc(`${year}-02-${febLastDay - 1}`),
          }),
          expect.objectContaining({
            dueDate: mar,
            periodStart: feb,
            periodEnd: utc(`${year}-03-30`),
          }),
        ]);
        expect(leasesRepo.update).toHaveBeenCalledWith('l1', {
          nextBillingDate: utc(`${year}-04-30`),
        });
      },
    );

    it('首期只生成房租押金账单并关联押金台账', async () => {
      leasesRepo.findOne.mockResolvedValue(buildLease({ depositAmount: 1000 }));
      const result = await service.billUpTo('l1', {
        horizon: utc('2025-01-01'),
      });
      expect(result.billIds).toHaveLength(3);
      expect(depositService.linkToBill).toHaveBeenCalledWith(
        'd-ROOM',
        { billId: result.billIds[2] },
        expect.anything(),
      );
    });

    it('水电缺读数只挂起对应费用，不阻塞租金和游标', async () => {
      leasesRepo.findOne.mockResolvedValue(
        buildLease({ nextBillingDate: utc('2025-02-01') }),
      );
      meterReadingsRepo.findOne.mockResolvedValue(null);
      const result = await service.billUpTo('l1', {
        horizon: utc('2025-02-01'),
      });
      expect(result.billIds).toHaveLength(4);
      expect(billsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ name: '房租', status: BillStatus.UNPAID }),
      );
      expect(billsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          name: '水费',
          status: BillStatus.PENDING,
          confirmedAmount: null,
          totalAmount: null,
        }),
      );
      expect(billsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          name: '电费',
          status: BillStatus.PENDING,
          confirmedAmount: null,
          totalAmount: null,
        }),
      );
    });

    it('作废后补出只重建缺少费用，保留同周期其他应收', async () => {
      billsRepo.findOneBy.mockImplementation(({ name }) =>
        Promise.resolve(name === '房租' ? { id: 'existing-rent' } : null),
      );
      const result = await service.billUpTo('l1', {
        horizon: utc('2025-01-01'),
      });
      expect(result.billIds).toEqual([
        (billsRepo.save.mock.calls[0][0] as Bill).id,
      ]);
      expect(billsRepo.save).toHaveBeenCalledTimes(1);
      expect(billsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ name: '管理费' }),
      );
    });

    it.each([LeaseStatus.TERMINATED])('状态 %s 不出账', async (status) => {
      leasesRepo.findOne.mockResolvedValue(buildLease({ status }));
      expect(await service.billUpTo('l1')).toEqual({ billIds: [] });
      expect(billsRepo.save).not.toHaveBeenCalled();
    });

    it('日常补出最多十二期，按费用分别计数', async () => {
      leasesRepo.findOne.mockResolvedValue(buildLease({ endDate: null }));
      meterReadingsRepo.findOne.mockResolvedValue(null);
      const result = await service.billUpTo('l1', {
        horizon: utc('2027-01-01'),
      });
      expect(result.billIds).toHaveLength(2 + 11 * 4);
    });

    it('终止结算允许补齐超过十二期', async () => {
      leasesRepo.findOne.mockResolvedValue(
        buildLease({ status: LeaseStatus.ACTIVE, endDate: null }),
      );
      meterReadingsRepo.findOne.mockResolvedValue(null);
      const result = await service.billUpTo('l1', {
        horizon: utc('2026-01-01'),
        forTermination: true,
      });
      expect(result.billIds.length).toBeGreaterThan(2 + 11 * 4);
    });
  });
});
