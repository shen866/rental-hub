import { BillingAttempt } from '../../../shared/database/billing-attempt.entity';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { Meter, MeterType } from '../../apartments/entities/meter.entity';
import { MetersService } from '../../apartments';
import { DepositType } from '../../leases/entities/deposit.entity';
import { LeaseFee, FeeType } from '../../leases/entities/lease-fee.entity';
import {
  Lease,
  LeaseStatus,
  RentCycle,
} from '../../leases/entities/lease.entity';
import { DepositService, LeaseQueryService } from '../../leases';
import { BillingEngineService } from './billing-engine.service';
import { Bill, BillStatus } from '../entities/bill.entity';
import { BillCategory, BillItem } from '../entities/bill-item.entity';
import { MeterReading } from '../entities/meter-reading.entity';
import { PaymentsService } from './payments.service';
import { OutboxPublisher } from '../../events/outbox-publisher.service';

type RepoMock = {
  find: jest.Mock;
  findOne: jest.Mock;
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
  let billItemsRepo: RepoMock;
  let meterReadingsRepo: RepoMock;
  let paymentsService: { refreshBillTotals: jest.Mock };
  let leaseQueryService: { findById: jest.Mock; findActive: jest.Mock };
  let depositService: { create: jest.Mock };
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
          type: FeeType.MANAGEMENT,
          name: '管理费',
          amount: 50,
        } as LeaseFee,
      ],
      ...overrides,
    }) as Lease;

  /** 含水电条目的待抄表账单（applyUtilityReading 系列共用） */
  const billWithUtilityItems = () => ({
    id: 'b1',
    leaseId: 'l1',
    status: BillStatus.PENDING,
    paidAmount: 0,
    revision: 0,
    lease: buildLease(),
    items: [
      {
        id: 'i1',
        category: BillCategory.UTILITY,
        name: '水费',
        amount: 0,
        periodStart: utc('2025-01-01'),
        periodEnd: utc('2025-01-31'),
      },
      {
        id: 'i2',
        category: BillCategory.UTILITY,
        name: '电费',
        amount: 0,
        periodStart: utc('2025-01-01'),
        periodEnd: utc('2025-01-31'),
      },
    ],
  });

  /** 一期上下期水电读数（applyUtilityReading 系列共用） */
  const readings = {
    previousWater: 100,
    currentWater: 130,
    previousPower: 200,
    currentPower: 260,
  };

  beforeEach(async () => {
    billsRepo = createRepoMock();
    billItemsRepo = createRepoMock();
    meterReadingsRepo = createRepoMock();
    paymentsService = { refreshBillTotals: jest.fn() };
    leaseQueryService = { findById: jest.fn(), findActive: jest.fn() };
    depositService = { create: jest.fn() };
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

    const repoMap = new Map<unknown, RepoMock>([
      [
        Lease,
        {
          ...createRepoMock(),
          findOne: jest.fn().mockResolvedValue(buildLease()),
        },
      ],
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
      [BillItem, billItemsRepo],
      [MeterReading, meterReadingsRepo],
      [Meter, createRepoMock()],
    ]);
    const dataSource = {
      getRepository: jest.fn((entity) => repoMap.get(entity)),
      transaction: jest.fn((cb: (manager: unknown) => unknown) =>
        cb({ getRepository: (entity: unknown) => repoMap.get(entity) }),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BillingEngineService,
        { provide: DataSource, useValue: dataSource },
        { provide: PaymentsService, useValue: paymentsService },
        { provide: LeaseQueryService, useValue: leaseQueryService },
        { provide: DepositService, useValue: depositService },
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

  describe('getNextBillingDate', () => {
    it('返回第一个 ≥ today 的出账日（月付）', () => {
      const next = service.getNextBillingDate(
        buildLease({ startDate: utc('2025-01-01') }),
        utc('2025-03-15'),
      );
      expect(next).toEqual(utc('2025-04-01'));
    });

    it('today 恰为出账日时返回当天', () => {
      const next = service.getNextBillingDate(
        buildLease({ startDate: utc('2025-01-01') }),
        utc('2025-04-01'),
      );
      expect(next).toEqual(utc('2025-04-01'));
    });

    it('按付款周期推算（季付）', () => {
      const next = service.getNextBillingDate(
        buildLease({
          startDate: utc('2025-01-10'),
          rentCycle: RentCycle.QUARTERLY,
          endDate: utc('2026-01-09'),
        }),
        utc('2025-02-01'),
      );
      expect(next).toEqual(utc('2025-04-10'));
    });

    it('租约剩余期内无后续出账日时返回 null', () => {
      const next = service.getNextBillingDate(
        buildLease({
          startDate: utc('2025-01-01'),
          endDate: utc('2025-03-20'),
        }),
        utc('2025-03-15'),
      );
      expect(next).toBeNull();
    });

    it('EXPIRED 占用中的租约不钳结束日，继续推算下次出账日', () => {
      const next = service.getNextBillingDate(
        buildLease({
          startDate: utc('2025-01-01'),
          endDate: utc('2025-03-20'),
          status: LeaseStatus.EXPIRED,
        }),
        utc('2025-04-15'),
      );
      expect(next).toEqual(utc('2025-05-01'));
    });
  });

  describe('generateBillForBillingDate', () => {
    it('同租约同出账日已存在未作废非押金账单时跳过（幂等）', async () => {
      const existing = {
        id: 'b0',
        items: [{ category: BillCategory.RENT }],
      };
      billsRepo.find.mockResolvedValue([existing]);
      const bill = await service.generateBillForBillingDate(
        buildLease(),
        utc('2025-02-01'),
      );
      expect(bill?.id).toBe('b0');
      expect(billsRepo.save).not.toHaveBeenCalled();
    });

    it('已存在的账单仅含押金条目时不视为已生成', async () => {
      billsRepo.find.mockResolvedValue([
        { id: 'b0', items: [{ category: BillCategory.DEPOSIT }] },
      ]);
      const bill = await service.generateBillForBillingDate(
        buildLease(),
        utc('2025-01-01'),
      );
      expect(billsRepo.save).toHaveBeenCalled();
      expect(bill?.id).not.toBe('b0');
    });

    it('首期账单只含房租与费用条目（无水电）', async () => {
      billsRepo.find.mockResolvedValue([]);
      await service.generateBillForBillingDate(buildLease(), utc('2025-01-01'));
      expect(billsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: BillStatus.UNPAID }),
      );
      const items = billItemsRepo.save.mock.calls[0][0] as Array<
        Partial<BillItem>
      >;
      expect(items).toHaveLength(2);
      expect(items[0]).toEqual(
        expect.objectContaining({
          category: BillCategory.RENT,
          name: '房租',
          amount: 1000,
          periodStart: utc('2025-01-01'),
          periodEnd: utc('2025-01-31'),
        }),
      );
      expect(items[1]).toEqual(
        expect.objectContaining({
          category: BillCategory.FEE,
          name: '管理费',
          amount: 50,
        }),
      );
    });

    it('非首期且读数齐全时直接计算水电金额', async () => {
      billsRepo.find.mockResolvedValue([]);
      meterReadingsRepo.findOne
        .mockResolvedValueOnce({ id: 'w1', value: 100 })
        .mockResolvedValueOnce({ id: 'w2', value: 130 })
        .mockResolvedValueOnce({ id: 'p1', value: 200 })
        .mockResolvedValueOnce({ id: 'p2', value: 260 });
      await service.generateBillForBillingDate(buildLease(), utc('2025-02-01'));
      expect(billsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: BillStatus.UNPAID }),
      );
      const items = billItemsRepo.save.mock.calls[0][0] as Array<
        Partial<BillItem>
      >;
      expect(items).toHaveLength(4);
      expect(items[2]).toEqual(
        expect.objectContaining({
          category: BillCategory.UTILITY,
          name: '水费',
          amount: 150,
          periodStart: utc('2025-01-01'),
          periodEnd: utc('2025-01-31'),
        }),
      );
      expect(items[3]).toEqual(
        expect.objectContaining({
          category: BillCategory.UTILITY,
          name: '电费',
          amount: 60,
        }),
      );
      // 无外部事务时自包事务（ADR-002），manager 为事务内 manager
      expect(paymentsService.refreshBillTotals).toHaveBeenCalledWith(
        'b1',
        expect.anything(),
      );
    });

    it('读数缺失时账单置为 PENDING，水电条目金额为 0', async () => {
      billsRepo.find.mockResolvedValue([]);
      meterReadingsRepo.findOne.mockResolvedValue(null);
      await service.generateBillForBillingDate(buildLease(), utc('2025-02-01'));
      expect(billsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: BillStatus.PENDING }),
      );
      const items = billItemsRepo.save.mock.calls[0][0] as Array<
        Partial<BillItem>
      >;
      expect(items[2]).toEqual(
        expect.objectContaining({ name: '水费', amount: 0 }),
      );
      expect(items[3]).toEqual(
        expect.objectContaining({ name: '电费', amount: 0 }),
      );
    });

    it('起止读数为同一条记录时视为读数不足（PENDING）', async () => {
      billsRepo.find.mockResolvedValue([]);
      meterReadingsRepo.findOne
        .mockResolvedValueOnce({ id: 'w1', value: 100 })
        .mockResolvedValueOnce({ id: 'w1', value: 100 })
        .mockResolvedValueOnce({ id: 'p1', value: 200 })
        .mockResolvedValueOnce({ id: 'p2', value: 260 });
      await service.generateBillForBillingDate(buildLease(), utc('2025-02-01'));
      expect(billsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: BillStatus.PENDING }),
      );
    });

    it('skipIfIncomplete 为 true 且读数不足时返回 null 且不出账', async () => {
      billsRepo.find.mockResolvedValue([]);
      meterReadingsRepo.findOne.mockResolvedValue(null);
      const bill = await service.generateBillForBillingDate(
        buildLease(),
        utc('2025-02-01'),
        undefined,
        true,
      );
      expect(bill).toBeNull();
      expect(billsRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('generateLeaseBills', () => {
    it('DRAFT 不生成账单，EXPIRED 继续出账（占用费）', async () => {
      expect(
        await service.generateLeaseBills(
          buildLease({ status: LeaseStatus.DRAFT }),
          { today: utc('2025-03-01') },
        ),
      ).toEqual([]);

      billsRepo.find.mockResolvedValue([]);
      meterReadingsRepo.findOne.mockResolvedValue(null);
      const bills = await service.generateLeaseBills(
        buildLease({ status: LeaseStatus.EXPIRED }),
        { today: utc('2025-03-01') },
      );
      expect(bills.length).toBeGreaterThan(0);
      expect(billsRepo.save).toHaveBeenCalled();
    });

    it('为每个出账日各生成一张账单', async () => {
      billsRepo.find.mockResolvedValue([]);
      meterReadingsRepo.findOne.mockResolvedValue(null);
      const bills = await service.generateLeaseBills(
        buildLease({ startDate: utc('2025-10-01') }),
        { today: utc('2025-12-15') },
      );
      expect(bills).toHaveLength(3);
      expect(bills.map((b) => b.id)).toEqual(['b1', 'b2', 'b3']);
    });

    it('onlyCurrentPeriod 只生成最后一个出账日的账单', async () => {
      billsRepo.find.mockResolvedValue([]);
      meterReadingsRepo.findOne.mockResolvedValue(null);
      const bills = await service.generateLeaseBills(
        buildLease({ startDate: utc('2025-10-01') }),
        { today: utc('2025-12-15'), onlyCurrentPeriod: true },
      );
      expect(bills).toHaveLength(1);
      expect(bills[0].billingDate).toEqual(utc('2025-12-01'));
    });

    it('skipIncompleteBills 为 true 时只生成首期与读数完整的账期', async () => {
      billsRepo.find.mockResolvedValue([]);
      // 2025-01-01 为首期（无水电），2025-02-01 后付周期 1/1~1/31 读数缺失
      meterReadingsRepo.findOne.mockResolvedValue(null);
      const bills = await service.generateLeaseBills(buildLease(), {
        today: utc('2025-02-01'),
        skipIncompleteBills: true,
      });
      expect(bills).toHaveLength(1);
      expect(bills[0].billingDate).toEqual(utc('2025-01-01'));
    });
  });

  describe('generateBills / generateCurrentBills', () => {
    it('指定租约不存在时抛出 404', async () => {
      leaseQueryService.findById.mockResolvedValue(null);
      await expect(service.generateBills({ leaseId: 'l9' })).rejects.toThrow(
        NotFoundException,
      );
    });

    it('指定租约时只为该租约生成', async () => {
      leaseQueryService.findById.mockResolvedValue(buildLease());
      billsRepo.find.mockResolvedValue([]);
      const result = await service.generateBills({
        leaseId: 'l1',
        today: utc('2025-01-10'),
      });
      expect(result.leaseCount).toBe(1);
      expect(result.billIds).toEqual(['b1']);
    });

    it('未指定租约时为所有 ACTIVE 租约生成', async () => {
      leaseQueryService.findActive.mockResolvedValue([
        buildLease(),
        buildLease({ id: 'l2', roomId: 'r2' }),
      ]);
      billsRepo.find.mockResolvedValue([]);
      const result = await service.generateCurrentBills(utc('2025-01-10'));
      expect(leaseQueryService.findActive).toHaveBeenCalledWith({
        fees: true,
      });
      expect(result.leaseCount).toBe(2);
      expect(result.billIds).toEqual(['b1', 'b2']);
    });
  });

  describe('createDepositBill', () => {
    it('金额小于等于 0 时不创建', async () => {
      await expect(
        service.createDepositBill(buildLease(), DepositType.ROOM, 0),
      ).resolves.toBeNull();
      expect(billsRepo.save).not.toHaveBeenCalled();
    });

    it('创建押金账单、押金条目与押金记录', async () => {
      depositService.create.mockResolvedValue({ billId: 'b1' });
      const deposit = await service.createDepositBill(
        buildLease(),
        DepositType.KEY,
        200,
      );
      expect(billsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          leaseId: 'l1',
          status: BillStatus.UNPAID,
          totalAmount: 200,
          paidAmount: 0,
          billingDate: utc('2025-01-01'),
        }),
      );
      expect(billItemsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          billId: 'b1',
          category: BillCategory.DEPOSIT,
          name: '钥匙押金',
          amount: 200,
          periodStart: utc('2025-01-01'),
          periodEnd: utc('2025-12-31'),
        }),
      );
      expect(depositService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          leaseId: 'l1',
          billId: 'b1',
          type: DepositType.KEY,
          amount: 200,
        }),
        expect.anything(),
      );
      expect(deposit).toEqual(expect.objectContaining({ billId: 'b1' }));
    });
  });

  describe('applyUtilityReadingToBill', () => {
    it('账单不存在时抛出 404', async () => {
      billsRepo.findOne.mockResolvedValue(null);
      await expect(
        service.applyUtilityReadingToBill('b9', readings),
      ).rejects.toThrow(NotFoundException);
    });

    it('账单缺少水电条目时抛出 400', async () => {
      billsRepo.findOne.mockResolvedValue({
        ...billWithUtilityItems(),
        items: [],
      });
      await expect(
        service.applyUtilityReadingToBill('b1', readings),
      ).rejects.toThrow(BadRequestException);
    });

    it('本期读数小于上期读数时抛出 400（负用量拒绝）', async () => {
      billsRepo.findOne.mockResolvedValue(billWithUtilityItems());
      await expect(
        service.applyUtilityReadingToBill('b1', {
          ...readings,
          currentWater: 90,
        }),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.applyUtilityReadingToBill('b1', {
          ...readings,
          currentPower: 100,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('按租约单价更新水电金额、账单置为 UNPAID 并 upsert 读数', async () => {
      billsRepo.findOne.mockResolvedValue(billWithUtilityItems());
      meterReadingsRepo.findOne
        .mockResolvedValueOnce({ id: 'm1', value: 100 })
        .mockResolvedValue(null);
      await service.applyUtilityReadingToBill('b1', readings);
      expect(billItemsRepo.update).toHaveBeenCalledWith('i1', {
        amount: 150,
        confirmation: 'CONFIRMED',
        confirmationReason: null,
      });
      expect(billItemsRepo.update).toHaveBeenCalledWith('i2', {
        amount: 60,
        confirmation: 'CONFIRMED',
        confirmationReason: null,
      });
      expect(billsRepo.update).toHaveBeenCalledWith('b1', {
        status: BillStatus.UNPAID,
      });
      // 相同读数幂等复用，禁止覆盖历史
      expect(meterReadingsRepo.update).not.toHaveBeenCalled();
      expect(meterReadingsRepo.save).toHaveBeenCalledTimes(3);
      expect(meterReadingsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          leaseId: 'l1',
          meterId: 'mw1',
          readingDate: utc('2025-01-31'),
          value: 130,
        }),
      );
      // 无外部事务时自包事务，回写收到事务 manager
      expect(paymentsService.refreshBillTotals).toHaveBeenCalledWith(
        'b1',
        expect.objectContaining({ getRepository: expect.any(Function) }),
      );
    });
  });

  describe('applyUtilityReadingsBatch', () => {
    const item = (billId: string) => ({ billId, ...readings });

    it('全部成功时逐账单返回成功结果', async () => {
      billsRepo.findOne.mockResolvedValue(billWithUtilityItems());
      const results = await service.applyUtilityReadingsBatch({
        items: [item('b1'), item('b2')],
      });
      expect(results).toEqual([
        { billId: 'b1', success: true },
        { billId: 'b2', success: true },
      ]);
    });

    it('单期失败只标记该条，不影响其他期次', async () => {
      billsRepo.findOne.mockImplementation(
        ({ where }: { where: { id: string } }) =>
          Promise.resolve(where.id === 'b1' ? billWithUtilityItems() : null),
      );
      const results = await service.applyUtilityReadingsBatch({
        items: [item('b1'), item('b9')],
      });
      expect(results).toHaveLength(2);
      expect(results[0]).toEqual({ billId: 'b1', success: true });
      expect(results[1]).toEqual({
        billId: 'b9',
        success: false,
        error: '账单不存在',
      });
    });

    it('非业务异常整体上抛', async () => {
      billsRepo.findOne.mockRejectedValue(new Error('数据库连接失败'));
      await expect(
        service.applyUtilityReadingsBatch({ items: [item('b1')] }),
      ).rejects.toThrow('数据库连接失败');
    });
  });

  describe('retryBillBilling', () => {
    const pendingBill = () => ({
      id: 'b1',
      leaseId: 'l1',
      status: BillStatus.PENDING,
      paidAmount: 0,
      revision: 0,
      lease: buildLease(),
      items: [
        {
          id: 'i1',
          category: BillCategory.UTILITY,
          name: '水费',
          amount: 0,
          periodStart: utc('2025-01-01'),
          periodEnd: utc('2025-01-31'),
        },
        {
          id: 'i2',
          category: BillCategory.UTILITY,
          name: '电费',
          amount: 0,
          periodStart: utc('2025-01-01'),
          periodEnd: utc('2025-01-31'),
        },
      ],
    });

    it('账单不存在时抛出 404', async () => {
      billsRepo.findOne.mockResolvedValue(null);
      await expect(service.retryBillBilling('b9')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('无水电条目时保持原状', async () => {
      const bill = { ...pendingBill(), items: [] };
      billsRepo.findOne.mockResolvedValue(bill);
      const result = await service.retryBillBilling('b1');
      expect(result).toBe(bill);
      expect(billItemsRepo.update).not.toHaveBeenCalled();
    });

    it('读数仍不齐全时保持原状', async () => {
      billsRepo.findOne.mockResolvedValue(pendingBill());
      meterReadingsRepo.findOne.mockResolvedValue(null);
      const result = await service.retryBillBilling('b1');
      expect(result.status).toBe(BillStatus.PENDING);
      expect(billItemsRepo.update).toHaveBeenCalledWith(
        'i1',
        expect.objectContaining({
          amount: 0,
          confirmation: expect.stringMatching(
            /MISSING_READING|INVALID_READING/,
          ),
        }),
      );
    });

    it('读数倒退时保持原状', async () => {
      billsRepo.findOne.mockResolvedValue(pendingBill());
      meterReadingsRepo.findOne
        .mockResolvedValueOnce({ id: 'w1', value: 100 })
        .mockResolvedValueOnce({ id: 'w2', value: 90 })
        .mockResolvedValueOnce({ id: 'p1', value: 200 })
        .mockResolvedValueOnce({ id: 'p2', value: 260 });
      const result = await service.retryBillBilling('b1');
      expect(result.status).toBe(BillStatus.PENDING);
      expect(billItemsRepo.update).toHaveBeenCalledWith(
        'i1',
        expect.objectContaining({
          amount: 0,
          confirmation: expect.stringMatching(
            /MISSING_READING|INVALID_READING/,
          ),
        }),
      );
    });

    it('按已有读数重算水电条目并置为 UNPAID', async () => {
      const bill = pendingBill();
      billsRepo.findOne
        .mockResolvedValueOnce(bill)
        .mockResolvedValue({ ...bill, status: BillStatus.UNPAID });
      meterReadingsRepo.findOne
        .mockResolvedValueOnce({ id: 'w1', value: 100 })
        .mockResolvedValueOnce({ id: 'w2', value: 130 })
        .mockResolvedValueOnce({ id: 'p1', value: 200 })
        .mockResolvedValueOnce({ id: 'p2', value: 260 });
      await service.retryBillBilling('b1');
      expect(billItemsRepo.update).toHaveBeenCalledWith('i1', {
        amount: 150,
        confirmation: 'CONFIRMED',
        confirmationReason: null,
      });
      expect(billItemsRepo.update).toHaveBeenCalledWith('i2', {
        amount: 60,
        confirmation: 'CONFIRMED',
        confirmationReason: null,
      });
      expect(billsRepo.update).toHaveBeenCalledWith('b1', {
        revision: 1,
      });
      // 无外部事务时自包事务，回写收到事务 manager
      expect(paymentsService.refreshBillTotals).toHaveBeenCalledWith(
        'b1',
        expect.objectContaining({ getRepository: expect.any(Function) }),
      );
    });
  });

  describe('recalculateRoomUtilityBills', () => {
    const utilityItem = (id: string, name: string, amount: number): BillItem =>
      ({
        id,
        category: BillCategory.UTILITY,
        name,
        amount,
        periodStart: utc('2025-01-01'),
        periodEnd: utc('2025-01-31'),
      }) as BillItem;

    const billWith = (items: BillItem[], status = BillStatus.PENDING) => ({
      id: 'b1',
      leaseId: 'l1',
      status,
      lease: buildLease(),
      items,
    });

    const completeReadings = () => {
      meterReadingsRepo.findOne
        .mockResolvedValueOnce({ id: 'w1', value: 100 })
        .mockResolvedValueOnce({ id: 'w2', value: 130 })
        .mockResolvedValueOnce({ id: 'p1', value: 200 })
        .mockResolvedValueOnce({ id: 'p2', value: 260 });
    };

    it('周期账单金额变化时返回该账单 id', async () => {
      billsRepo.find.mockResolvedValue([
        billWith([utilityItem('i1', '水费', 0), utilityItem('i2', '电费', 0)]),
      ]);
      billsRepo.findOne
        .mockResolvedValueOnce(
          billWith([
            utilityItem('i1', '水费', 0),
            utilityItem('i2', '电费', 0),
          ]),
        )
        .mockResolvedValueOnce(
          billWith([
            utilityItem('i1', '水费', 0),
            utilityItem('i2', '电费', 0),
          ]),
        )
        .mockResolvedValueOnce(
          billWith([
            utilityItem('i1', '水费', 0),
            utilityItem('i2', '电费', 0),
          ]),
        )
        .mockResolvedValueOnce(
          billWith([
            utilityItem('i1', '水费', 150),
            utilityItem('i2', '电费', 60),
          ]),
        );
      completeReadings();

      await expect(service.recalculateRoomUtilityBills('r1')).resolves.toEqual([
        'b1',
      ]);
      expect(billsRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ lease: { roomId: 'r1' } }),
        }),
      );
    });

    it('退租结算单只登记水费条目时同样重算', async () => {
      billsRepo.find.mockResolvedValue([
        billWith([utilityItem('i1', '水费（尾期实算）', 0)]),
      ]);
      billsRepo.findOne
        .mockResolvedValueOnce(
          billWith([utilityItem('i1', '水费（尾期实算）', 0)]),
        )
        .mockResolvedValueOnce(
          billWith([utilityItem('i1', '水费（尾期实算）', 0)]),
        )
        .mockResolvedValueOnce(
          billWith([utilityItem('i1', '水费（尾期实算）', 0)]),
        )
        .mockResolvedValueOnce(
          billWith([utilityItem('i1', '水费（尾期实算）', 150)]),
        );
      completeReadings();

      await expect(service.recalculateRoomUtilityBills('r1')).resolves.toEqual([
        'b1',
      ]);
      expect(billItemsRepo.update).toHaveBeenCalledWith('i1', {
        amount: 150,
        confirmation: 'CONFIRMED',
        confirmationReason: null,
      });
      expect(billItemsRepo.update).not.toHaveBeenCalledWith('i2', {
        amount: 60,
      });
    });

    it('读数不足时保持原状且不列入重算结果', async () => {
      const unchanged = billWith([
        utilityItem('i1', '水费', 0),
        utilityItem('i2', '电费', 0),
      ]);
      billsRepo.find.mockResolvedValue([unchanged]);
      billsRepo.findOne.mockResolvedValue(unchanged);
      meterReadingsRepo.findOne.mockResolvedValue(null);

      await expect(service.recalculateRoomUtilityBills('r1')).resolves.toEqual(
        [],
      );
      expect(billItemsRepo.update).toHaveBeenCalledWith(
        'i1',
        expect.objectContaining({ confirmation: 'MISSING_READING' }),
      );
    });
  });

  describe('导入租约水电接续出账', () => {
    it('数据截止日尚未到达也按接续点出账', async () => {
      const imported = buildLease({
        startDate: utc('2026-09-01'),
        endDate: utc('2027-08-31'),
        status: LeaseStatus.ACTIVE,
        importHandover: {
          sourceName: '台账',
          leaseRef: 'L1',
          batchId: 'b1',
          cutoffDate: '2026-09-25',
          termType: '固定期限',
          occupancy: '在住',
          rentKnown: true,
          cycleKnown: true,
          waterPriceKnown: true,
          powerPriceKnown: true,
          depositKnown: true,
          keyDepositKnown: true,
          rentFrom: '2026-10-01',
          waterReadingId: 'reading-base',
          powerReadingId: null,
          waterBillingMode: 'METERED',
          powerBillingMode: 'INCLUDED',
          managementStatus: 'MANAGED',
          managedAt: '2026-09-25T00:00:00.000Z',
        },
      });
      const importedLeaseRepo = {
        ...createRepoMock(),
        findOne: jest.fn().mockResolvedValue(imported),
      };
      const repos = new Map<unknown, RepoMock>([
        [Lease, importedLeaseRepo],
        [Bill, billsRepo],
        [BillItem, billItemsRepo],
        [MeterReading, meterReadingsRepo],
      ]);
      const dataSource = {
        getRepository: (entity: unknown) => repos.get(entity),
        transaction: (run: (manager: unknown) => unknown) =>
          run({ getRepository: (entity: unknown) => repos.get(entity) }),
      };
      const engine = new BillingEngineService(
        dataSource as unknown as DataSource,
        paymentsService as unknown as PaymentsService,
        leaseQueryService as unknown as LeaseQueryService,
        depositService as unknown as DepositService,
        metersService as unknown as MetersService,
        { record: jest.fn() } as unknown as OutboxPublisher,
      );
      billsRepo.find.mockResolvedValue([]);
      billItemsRepo.findOne.mockResolvedValue(null);
      meterReadingsRepo.findOneByOrFail.mockResolvedValue({
        id: 'reading-base',
        meterId: 'mw1',
        readingDate: utc('2026-08-31'),
        value: 120,
      });
      meterReadingsRepo.findOne.mockResolvedValue({
        id: 'reading-current',
        meterId: 'mw1',
        readingDate: utc('2026-09-05'),
        value: 123,
      });

      const bills = await engine.generateLeaseBills(imported, {
        today: utc('2026-09-20'),
      });

      expect(bills).toHaveLength(1);
      expect(bills[0].items).toEqual([
        expect.objectContaining({
          name: '水费',
          amount: 15,
          periodEnd: utc('2026-09-05'),
        }),
      ]);
    });
  });
});
