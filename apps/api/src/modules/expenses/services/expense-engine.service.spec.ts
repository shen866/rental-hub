import { BillingAttempt } from '../../../shared/database/billing-attempt.entity';
import { BILLING_CATCH_UP_LIMIT } from '../../../shared/billing-catch-up';
import { Logger } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { MeterType } from '../../apartments/entities/meter.entity';
import { MetersService } from '../../apartments';
import { MeterReading } from '../../bills/entities/meter-reading.entity';
import { RentCycle } from '../../leases/entities/lease.entity';
import {
  EscalationType,
  MasterLease,
  MasterLeaseStatus,
  UtilityBillingMode,
} from '../../master-leases/entities/master-lease.entity';
import {
  MasterLeaseLifecycleService,
  MasterLeaseQueryService,
} from '../../master-leases';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { ExpenseCategory, ExpenseItem } from '../entities/expense-item.entity';
import { Expense, ExpenseStatus } from '../entities/expense.entity';
import { ExpenseEngineService } from './expense-engine.service';
import { ExpensePaymentsService } from './expense-payments.service';
import { SystemState } from '../../setup/entities/system-state.entity';

type RepoMock = {
  find: jest.Mock;
  findOne: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
  update: jest.Mock;
};

const createRepoMock = (): RepoMock => ({
  find: jest.fn(),
  findOne: jest.fn(),
  create: jest.fn((data) => data),
  save: jest.fn((data) => Promise.resolve(data)),
  update: jest.fn(),
});

const utc = (value: string) => new Date(`${value}T00:00:00Z`);

describe('ExpenseEngineService', () => {
  let service: ExpenseEngineService;
  let expensesRepo: RepoMock;
  let expenseItemsRepo: RepoMock;
  let meterReadingsRepo: RepoMock;
  let masterLeasesRepo: RepoMock;
  let paymentsService: { refreshExpenseTotals: jest.Mock };
  let masterLeaseQueries: { findById: jest.Mock; findEffective: jest.Mock };
  let metersService: { findApartmentMeter: jest.Mock };
  let expenseSeq: number;

  const buildMasterLease = (
    overrides: Partial<MasterLease> = {},
  ): MasterLease =>
    ({
      id: 'ml1',
      apartmentId: 'a1',
      landlordId: 'll1',
      startDate: utc('2025-01-01'),
      endDate: utc('2025-12-31'),
      rentAmount: 3000,
      rentCycle: RentCycle.MONTHLY,
      paymentDay: 1,
      depositAmount: 3000,
      waterUnitPrice: 4,
      powerUnitPrice: 0.8,
      freeRentDays: 0,
      escalations: [],
      status: MasterLeaseStatus.ACTIVE,
      ...overrides,
    }) as MasterLease;

  beforeEach(async () => {
    expensesRepo = createRepoMock();
    expenseItemsRepo = createRepoMock();
    meterReadingsRepo = createRepoMock();
    masterLeasesRepo = createRepoMock();
    paymentsService = { refreshExpenseTotals: jest.fn() };
    masterLeaseQueries = { findById: jest.fn(), findEffective: jest.fn() };
    // 总表按类型解析：水表 amw / 电表 amp（倍率 1）
    metersService = {
      findApartmentMeter: jest.fn((_apartmentId: string, type: MeterType) =>
        Promise.resolve({
          id: type === MeterType.WATER ? 'amw' : 'amp',
          multiplier: 1,
        }),
      ),
    };
    expenseSeq = 0;
    expensesRepo.save.mockImplementation((data) =>
      Promise.resolve({ id: `e${++expenseSeq}`, ...data }),
    );
    // 周期账单存在性兜底默认无存量；需要时按用例覆盖
    expensesRepo.find.mockResolvedValue([]);

    const repoMap = new Map<unknown, RepoMock>([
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
      [Expense, expensesRepo],
      [ExpenseItem, expenseItemsRepo],
      [MeterReading, meterReadingsRepo],
      [MasterLease, masterLeasesRepo],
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
      transaction: jest.fn((cb: (manager: unknown) => unknown) =>
        cb({ getRepository: (entity: unknown) => repoMap.get(entity) }),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ExpenseEngineService,
        { provide: DataSource, useValue: dataSource },
        { provide: ExpensePaymentsService, useValue: paymentsService },
        { provide: MasterLeaseQueryService, useValue: masterLeaseQueries },
        MasterLeaseLifecycleService,
        { provide: OutboxPublisher, useValue: { record: jest.fn() } },
        { provide: MetersService, useValue: metersService },
      ],
    }).compile();
    service = module.get(ExpenseEngineService);
  });

  describe('月末锚定', () => {
    it('1 月 31 日起租跨闰年 2 月后仍回到 31 日，短月只钳当期', () => {
      const masterLease = buildMasterLease({
        startDate: utc('2024-01-31'),
        endDate: utc('2024-05-31'),
      });
      const dates = service.getBillingDatesThrough(
        masterLease,
        utc('2024-05-31'),
      );
      expect(dates).toEqual([
        utc('2024-01-31'),
        utc('2024-02-29'),
        utc('2024-03-31'),
        utc('2024-04-30'),
        utc('2024-05-31'),
      ]);
      expect(
        service.calculateBillingPeriods(masterLease, utc('2024-03-31'))
          .postpaid,
      ).toEqual({ start: utc('2024-02-29'), end: utc('2024-03-30') });
    });

    it('游标处于 2 月 28 日时下一期仍按原点回到 3 月 31 日', async () => {
      masterLeasesRepo.findOne.mockResolvedValue(
        buildMasterLease({
          startDate: utc('2025-01-31'),
          endDate: utc('2025-04-30'),
          nextBillingDate: utc('2025-02-28'),
        }),
      );
      await service.billExpensesUpTo('ml1', { horizon: utc('2025-02-28') });
      expect(masterLeasesRepo.update).toHaveBeenCalledWith('ml1', {
        nextBillingDate: utc('2025-03-31'),
      });
    });
  });

  describe('nominalRent（递增公式，§5.5）', () => {
    it('无递增档位时各期均为基数租金', () => {
      const masterLease = buildMasterLease();
      expect(service.nominalRent(masterLease, 1)).toBe(3000);
      expect(service.nominalRent(masterLease, 5)).toBe(3000);
    });

    it('比例档：到达起始周期当期一次性上调，之后保持', () => {
      const masterLease = buildMasterLease({
        escalations: [
          { startCycle: 3, type: EscalationType.RATE, value: 0.05 },
        ],
      });
      expect(service.nominalRent(masterLease, 2)).toBe(3000);
      expect(service.nominalRent(masterLease, 3)).toBe(3150);
      expect(service.nominalRent(masterLease, 5)).toBe(3150);
    });

    it('多个比例档叠加：多档依次乘法生效', () => {
      const masterLease = buildMasterLease({
        escalations: [
          { startCycle: 3, type: EscalationType.RATE, value: 0.05 },
          { startCycle: 6, type: EscalationType.RATE, value: 0.05 },
        ],
      });
      expect(service.nominalRent(masterLease, 3)).toBe(3150);
      expect(service.nominalRent(masterLease, 5)).toBe(3150);
      expect(service.nominalRent(masterLease, 6)).toBe(3307.5);
    });

    it('金额档：到达起始周期当期加固定金额', () => {
      const masterLease = buildMasterLease({
        escalations: [
          { startCycle: 4, type: EscalationType.AMOUNT, value: 100 },
        ],
      });
      expect(service.nominalRent(masterLease, 3)).toBe(3000);
      expect(service.nominalRent(masterLease, 4)).toBe(3100);
    });

    it('比例/金额混合：乱序录入也按 startCycle 升序依次应用', () => {
      const masterLease = buildMasterLease({
        escalations: [
          { startCycle: 6, type: EscalationType.AMOUNT, value: 100 },
          { startCycle: 3, type: EscalationType.RATE, value: 0.05 },
        ],
      });
      // 第 3 期 ×1.05 → 3150；第 6 期 +100 → 3250
      expect(service.nominalRent(masterLease, 5)).toBe(3150);
      expect(service.nominalRent(masterLease, 6)).toBe(3250);
    });
  });

  describe('calculateRentAmount（T1 计费口径：免租不参与计费）', () => {
    it('无免租时首期按名义租金', () => {
      expect(
        service.calculateRentAmount(buildMasterLease(), utc('2025-01-01')),
      ).toBe(3000);
    });

    it('freeRentDays 不再扣减租金（仅展示/追溯字段）', () => {
      const masterLease = buildMasterLease({ freeRentDays: 10 });
      expect(service.calculateRentAmount(masterLease, utc('2025-01-01'))).toBe(
        3000,
      );
      expect(service.calculateRentAmount(masterLease, utc('2025-02-01'))).toBe(
        3000,
      );
    });

    it('免租改由 rentStartDate 表达：起收租日前不出账', () => {
      const masterLease = buildMasterLease({
        rentStartDate: utc('2025-02-01'),
      });
      const dates = service.getBillingDatesThrough(
        masterLease,
        utc('2025-03-15'),
      );
      expect(dates.map((date) => date.toISOString())).toEqual([
        utc('2025-02-01').toISOString(),
        utc('2025-03-01').toISOString(),
      ]);
    });

    it('rentStartDate 缺省回退 startDate（兼容旧数据）', () => {
      const masterLease = buildMasterLease();
      expect(service.resolveRentStart(masterLease).toISOString()).toBe(
        utc('2025-01-01').toISOString(),
      );
    });

    it('递增档不受 rentStartDate 影响仍按期数计算', () => {
      const masterLease = buildMasterLease({
        rentStartDate: utc('2025-02-01'),
        escalations: [{ startCycle: 2, type: EscalationType.RATE, value: 0.1 }],
      });
      // 第 2 期（2025-02-01 起收）名义租金 3300
      expect(service.calculateRentAmount(masterLease, utc('2025-02-01'))).toBe(
        3300,
      );
    });
  });

  describe('billExpensesUpTo', () => {
    const savedItemsAt = (index: number) =>
      expenseItemsRepo.save.mock.calls[index][0] as Array<Partial<ExpenseItem>>;
    const firstSavedItems = () => savedItemsAt(0);

    it('幂等重跑：同合同同出账日已有未作废应付则跳过，不新建且游标照推', async () => {
      masterLeasesRepo.findOne.mockResolvedValue(
        buildMasterLease({ nextBillingDate: utc('2025-02-01') }),
      );
      // 存量合并账单（billKind 为 null）视为租金与水电均已存在
      expensesRepo.find.mockResolvedValue([{ id: 'e0', billKind: null }]);
      const result = await service.billExpensesUpTo('ml1', {
        horizon: utc('2025-02-10'),
      });
      expect(result).toEqual({ expenseIds: [] });
      expect(expensesRepo.save).not.toHaveBeenCalled();
      expect(masterLeasesRepo.update).toHaveBeenCalledWith('ml1', {
        nextBillingDate: utc('2025-03-01'),
      });
    });

    it('首期只含整租租金条目（无水电）', async () => {
      masterLeasesRepo.findOne.mockResolvedValue(
        buildMasterLease({ nextBillingDate: utc('2025-01-01') }),
      );
      expensesRepo.find.mockResolvedValue([]);
      const result = await service.billExpensesUpTo('ml1', {
        horizon: utc('2025-01-10'),
      });
      expect(masterLeasesRepo.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'ml1' },
          lock: { mode: 'pessimistic_write' },
        }),
      );
      expect(result.expenseIds).toEqual(['e1']);
      expect(expensesRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          masterLeaseId: 'ml1',
          billingDate: utc('2024-12-25'),
          status: ExpenseStatus.UNPAID,
        }),
      );
      const items = firstSavedItems();
      expect(items).toHaveLength(1);
      expect(items[0]).toEqual(
        expect.objectContaining({
          category: ExpenseCategory.RENT,
          name: '整租租金',
          amount: 3000,
          periodStart: utc('2025-01-01'),
          periodEnd: utc('2025-01-31'),
        }),
      );
      // 周期账单不含押金条目（押金走独立押金应付账单）
      expect(
        items.some((item) => item.category === ExpenseCategory.OTHER),
      ).toBe(false);
      expect(
        items.some((item) => item.category === ExpenseCategory.DEPOSIT),
      ).toBe(false);
      expect(masterLeasesRepo.update).toHaveBeenCalledWith('ml1', {
        nextBillingDate: utc('2025-02-01'),
      });
    });

    it('递增档位金额体现在租金条目', async () => {
      masterLeasesRepo.findOne.mockResolvedValue(
        buildMasterLease({
          nextBillingDate: utc('2025-02-01'),
          escalations: [
            { startCycle: 2, type: EscalationType.RATE, value: 0.1 },
          ],
        }),
      );
      expensesRepo.find.mockResolvedValue([]);
      await service.billExpensesUpTo('ml1', { horizon: utc('2025-02-10') });
      const items = firstSavedItems();
      expect(items[0]).toEqual(
        expect.objectContaining({ name: '整租租金', amount: 3300 }),
      );
    });

    it('非首期读数齐全时直接计算总表水电金额', async () => {
      masterLeasesRepo.findOne.mockResolvedValue(
        buildMasterLease({ nextBillingDate: utc('2025-02-01') }),
      );
      expensesRepo.find.mockResolvedValue([]);
      meterReadingsRepo.findOne
        .mockResolvedValueOnce({ id: 'w1', value: 100 })
        .mockResolvedValueOnce({ id: 'w2', value: 120 })
        .mockResolvedValueOnce({ id: 'p1', value: 500 })
        .mockResolvedValueOnce({ id: 'p2', value: 600 });
      await service.billExpensesUpTo('ml1', { horizon: utc('2025-02-10') });
      expect(expensesRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: ExpenseStatus.UNPAID }),
      );
      // 租金（call0）与水电（call1）分两张账单
      expect(firstSavedItems()).toHaveLength(1);
      const items = savedItemsAt(1);
      expect(items).toHaveLength(2);
      expect(items[0]).toEqual(
        expect.objectContaining({
          category: ExpenseCategory.UTILITY,
          name: '水费',
          amount: 80, // 20 吨 × 4
          periodStart: utc('2025-01-01'),
          periodEnd: utc('2025-01-31'),
        }),
      );
      expect(items[1]).toEqual(
        expect.objectContaining({
          category: ExpenseCategory.UTILITY,
          name: '电费',
          amount: 80, // 100 度 × 0.8
        }),
      );
      // 总额回写发生在事务 manager 内（不再是无 manager 的裸调用）
      expect(paymentsService.refreshExpenseTotals).toHaveBeenCalledWith(
        'e1',
        expect.anything(),
      );
    });

    it('总表读数不齐时置 PENDING，水电条目金额为 0', async () => {
      masterLeasesRepo.findOne.mockResolvedValue(
        buildMasterLease({ nextBillingDate: utc('2025-02-01') }),
      );
      expensesRepo.find.mockResolvedValue([]);
      meterReadingsRepo.findOne.mockResolvedValue(null);
      await service.billExpensesUpTo('ml1', { horizon: utc('2025-02-10') });
      expect(expensesRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: ExpenseStatus.PENDING }),
      );
      const items = savedItemsAt(1);
      expect(items[0]).toEqual(
        expect.objectContaining({ name: '水费', amount: 0 }),
      );
      expect(items[1]).toEqual(
        expect.objectContaining({ name: '电费', amount: 0 }),
      );
    });

    it('总表读数倒退时水电按 0 出账，状态保持 UNPAID 待人工修正', async () => {
      jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      masterLeasesRepo.findOne.mockResolvedValue(
        buildMasterLease({ nextBillingDate: utc('2025-02-01') }),
      );
      expensesRepo.find.mockResolvedValue([]);
      meterReadingsRepo.findOne
        .mockResolvedValueOnce({ id: 'w1', value: 120 })
        .mockResolvedValueOnce({ id: 'w2', value: 100 })
        .mockResolvedValueOnce({ id: 'p1', value: 500 })
        .mockResolvedValueOnce({ id: 'p2', value: 600 });
      await service.billExpensesUpTo('ml1', { horizon: utc('2025-02-10') });
      expect(expensesRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: ExpenseStatus.UNPAID }),
      );
      const items = savedItemsAt(1);
      expect(items[0]).toEqual(
        expect.objectContaining({ name: '水费', amount: 0 }),
      );
      expect(items[1]).toEqual(
        expect.objectContaining({ name: '电费', amount: 0 }),
      );
    });

    it('手工登记水电支出的合同：不读总表，不生成水电占位应付', async () => {
      masterLeasesRepo.findOne.mockResolvedValue(
        buildMasterLease({
          nextBillingDate: utc('2025-02-01'),
          utilityBillingMode: UtilityBillingMode.LANDLORD_BILL,
        }),
      );
      expensesRepo.find.mockResolvedValue([]);
      await service.billExpensesUpTo('ml1', { horizon: utc('2025-02-10') });
      expect(metersService.findApartmentMeter).not.toHaveBeenCalled();
      expect(meterReadingsRepo.findOne).not.toHaveBeenCalled();
      expect(expensesRepo.save).not.toHaveBeenCalledWith(
        expect.objectContaining({ billKind: 'UTILITY' }),
      );
      const items = expenseItemsRepo.save.mock.calls.flatMap(
        ([saved]) => saved,
      );
      expect(items).not.toEqual(
        expect.arrayContaining([expect.objectContaining({ name: '水费' })]),
      );
      expect(items).not.toEqual(
        expect.arrayContaining([expect.objectContaining({ name: '电费' })]),
      );
    });

    it('懒收养：游标为空时首期从 rentStartDate 出账，回写下一周期游标', async () => {
      masterLeasesRepo.findOne.mockResolvedValue(
        buildMasterLease({ rentStartDate: utc('2025-02-01') }),
      );
      expensesRepo.find.mockResolvedValue([]);
      const result = await service.billExpensesUpTo('ml1', {
        horizon: utc('2025-02-10'),
      });
      // 起收租日为 2/1（免租 1 月），但出账原点是 startDate 1/1：2/1 期仍带 1 月后付水电，故租金 + 水电两张
      expect(result.expenseIds).toEqual(['e1', 'e2']);
      expect(expensesRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          billingDate: utc('2025-01-25'),
          periodStart: utc('2025-02-01'),
        }),
      );
      expect(masterLeasesRepo.update).toHaveBeenCalledWith('ml1', {
        nextBillingDate: utc('2025-03-01'),
      });
    });

    it('懒收养：rentStartDate 为空时回退 startDate（兼容旧数据）', async () => {
      masterLeasesRepo.findOne.mockResolvedValue(buildMasterLease());
      expensesRepo.find.mockResolvedValue([]);
      const result = await service.billExpensesUpTo('ml1', {
        horizon: utc('2025-01-10'),
      });
      expect(result.expenseIds).toEqual(['e1']);
      expect(expensesRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          billingDate: utc('2024-12-25'),
          periodStart: utc('2025-01-01'),
        }),
      );
      expect(masterLeasesRepo.update).toHaveBeenCalledWith('ml1', {
        nextBillingDate: utc('2025-02-01'),
      });
    });

    it('EXPIRED（生效）合同继续出账', async () => {
      masterLeasesRepo.findOne.mockResolvedValue(
        buildMasterLease({
          status: MasterLeaseStatus.EXPIRED,
          startDate: utc('2025-10-01'),
          nextBillingDate: utc('2025-10-01'),
        }),
      );
      expensesRepo.find.mockResolvedValue([]);
      meterReadingsRepo.findOne.mockResolvedValue(null);
      const result = await service.billExpensesUpTo('ml1', {
        horizon: utc('2025-11-15'),
      });
      // 首期租金 1 张；次期租金 + 水电各 1 张
      expect(result.expenseIds).toHaveLength(3);
      expect(masterLeasesRepo.update).toHaveBeenCalledWith('ml1', {
        nextBillingDate: utc('2025-12-01'),
      });
    });

    it('DRAFT / RENEWED / TERMINATED 不出应付且不更新游标', async () => {
      for (const status of [MasterLeaseStatus.TERMINATED]) {
        masterLeasesRepo.findOne.mockResolvedValue(
          buildMasterLease({ status }),
        );
        expect(
          await service.billExpensesUpTo('ml1', { horizon: utc('2025-06-01') }),
        ).toEqual({ expenseIds: [] });
      }
      expect(expensesRepo.save).not.toHaveBeenCalled();
      expect(masterLeasesRepo.update).not.toHaveBeenCalled();
    });

    it('合同不存在时返回空结果（不再抛 NotFoundException）', async () => {
      masterLeasesRepo.findOne.mockResolvedValue(null);
      expect(
        await service.billExpensesUpTo('ml9', { horizon: utc('2025-06-01') }),
      ).toEqual({ expenseIds: [] });
      expect(expensesRepo.save).not.toHaveBeenCalled();
      expect(masterLeasesRepo.update).not.toHaveBeenCalled();
    });

    it('补跑封顶：单次调用最多出 12 期，游标停在下一期待续补', async () => {
      masterLeasesRepo.findOne.mockResolvedValue(
        buildMasterLease({
          startDate: utc('2025-01-01'),
          endDate: utc('2027-12-31'),
          nextBillingDate: utc('2025-01-01'),
        }),
      );
      expensesRepo.find.mockResolvedValue([]);
      meterReadingsRepo.findOne.mockResolvedValue(null);
      const result = await service.billExpensesUpTo('ml1', {
        horizon: utc('2027-06-01'),
      });
      // 12 期：首期仅租金，其余 11 期各租金 + 水电
      expect(result.expenseIds).toHaveLength(
        BILLING_CATCH_UP_LIMIT + BILLING_CATCH_UP_LIMIT - 1,
      );
      expect(expensesRepo.save).toHaveBeenCalledTimes(
        BILLING_CATCH_UP_LIMIT + BILLING_CATCH_UP_LIMIT - 1,
      );
      expect(masterLeasesRepo.update).toHaveBeenCalledWith('ml1', {
        nextBillingDate: utc('2026-01-01'),
      });
    });

    it('终止结算：允许 TERMINATING 并越过日常 12 期上限完整补账', async () => {
      masterLeasesRepo.findOne.mockResolvedValue(
        buildMasterLease({
          status: MasterLeaseStatus.ACTIVE,
          isTerminating: true,
          startDate: utc('2025-01-01'),
          endDate: utc('2027-12-31'),
          nextBillingDate: utc('2025-01-01'),
        }),
      );
      expensesRepo.find.mockResolvedValue([]);
      meterReadingsRepo.findOne.mockResolvedValue(null);

      const result = await service.billExpensesUpTo('ml1', {
        horizon: utc('2026-06-01'),
        forTermination: true,
      });

      expect(result.expenseIds).toHaveLength(35);
      expect(masterLeasesRepo.update).toHaveBeenCalledWith('ml1', {
        nextBillingDate: utc('2026-07-01'),
      });
    });

    it('日常出账：TERMINATING 仍不出应付且不更新游标', async () => {
      masterLeasesRepo.findOne.mockResolvedValue(
        buildMasterLease({
          status: MasterLeaseStatus.ACTIVE,
          isTerminating: true,
        }),
      );

      await expect(
        service.billExpensesUpTo('ml1', { horizon: utc('2026-06-01') }),
      ).resolves.toEqual({ expenseIds: [] });
      expect(expensesRepo.save).not.toHaveBeenCalled();
      expect(masterLeasesRepo.update).not.toHaveBeenCalled();
    });

    it('上界钳 endDate：horizon 超过合同结束日时出到结束日为止', async () => {
      masterLeasesRepo.findOne.mockResolvedValue(
        buildMasterLease({
          startDate: utc('2025-01-01'),
          endDate: utc('2025-03-31'),
        }),
      );
      expensesRepo.find.mockResolvedValue([]);
      meterReadingsRepo.findOne.mockResolvedValue(null);
      const result = await service.billExpensesUpTo('ml1', {
        horizon: utc('2025-06-01'),
      });
      // 1 月仅租金；2、3 月各租金 + 水电
      expect(result.expenseIds).toHaveLength(5);
      const lastSaved = expensesRepo.save.mock.calls.at(
        -1,
      )![0] as Partial<Expense>;
      expect(lastSaved.billingDate).toEqual(utc('2025-02-22'));
      expect(masterLeasesRepo.update).toHaveBeenCalledWith('ml1', {
        nextBillingDate: utc('2025-04-01'),
      });
    });
  });

  describe('billingFromDate（接管出账起点，数据迁移写入）', () => {
    const savedItemsAt = (index: number) =>
      expenseItemsRepo.save.mock.calls[index][0] as Array<Partial<ExpenseItem>>;
    const firstSavedItems = () => savedItemsAt(0);

    it('getBillingDatesThrough 以 billingFromDate 钳制起始游标', () => {
      const masterLease = buildMasterLease({
        startDate: utc('2024-01-01'),
        endDate: utc('2027-12-31'),
        billingFromDate: utc('2026-09-01'),
      });
      const dates = service.getBillingDatesThrough(
        masterLease,
        utc('2026-11-15'),
      );
      expect(dates.map((date) => date.toISOString())).toEqual([
        utc('2026-09-01').toISOString(),
        utc('2026-10-01').toISOString(),
        utc('2026-11-01').toISOString(),
      ]);
    });

    it('billingFromDate 早于 rentStartDate 时不起作用（钳制下界）', () => {
      const masterLease = buildMasterLease({
        startDate: utc('2025-01-01'),
        rentStartDate: utc('2025-02-01'),
        billingFromDate: utc('2025-01-15'),
      });
      const dates = service.getBillingDatesThrough(
        masterLease,
        utc('2025-03-15'),
      );
      expect(dates.map((date) => date.toISOString())).toEqual([
        utc('2025-02-01').toISOString(),
        utc('2025-03-01').toISOString(),
      ]);
    });

    it('懒收养：游标为空时首期从 billingFromDate 出账，接管首期仅租金条目', async () => {
      masterLeasesRepo.findOne.mockResolvedValue(
        buildMasterLease({
          startDate: utc('2024-01-01'),
          endDate: utc('2027-12-31'),
          billingFromDate: utc('2026-09-01'),
        }),
      );
      expensesRepo.find.mockResolvedValue([]);
      const result = await service.billExpensesUpTo('ml1', {
        horizon: utc('2026-09-10'),
      });
      expect(result.expenseIds).toEqual(['e1']);
      expect(expensesRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          billingDate: utc('2026-08-25'),
          periodStart: utc('2026-09-01'),
          status: ExpenseStatus.UNPAID,
        }),
      );
      const items = firstSavedItems();
      expect(items).toHaveLength(1);
      expect(items[0]).toEqual(
        expect.objectContaining({
          category: ExpenseCategory.RENT,
          name: '整租租金',
          amount: 3000,
        }),
      );
      expect(masterLeasesRepo.update).toHaveBeenCalledWith('ml1', {
        nextBillingDate: utc('2026-10-01'),
      });
    });

    it('接管后第二期起附加上期总表水电（首期不带接管前周期水电）', async () => {
      masterLeasesRepo.findOne.mockResolvedValue(
        buildMasterLease({
          startDate: utc('2024-01-01'),
          endDate: utc('2027-12-31'),
          billingFromDate: utc('2026-09-01'),
        }),
      );
      expensesRepo.find.mockResolvedValue([]);
      meterReadingsRepo.findOne
        .mockResolvedValueOnce({ id: 'w1', value: 100 })
        .mockResolvedValueOnce({ id: 'w2', value: 120 })
        .mockResolvedValueOnce({ id: 'p1', value: 500 })
        .mockResolvedValueOnce({ id: 'p2', value: 600 });
      const result = await service.billExpensesUpTo('ml1', {
        horizon: utc('2026-10-10'),
      });
      // 9 月租金 1 张；10 月租金 1 张 + 水电 1 张
      expect(result.expenseIds).toEqual(['e1', 'e2', 'e3']);
      expect(firstSavedItems()).toHaveLength(1);
      expect(savedItemsAt(1)).toHaveLength(1);
      const utilityItems = savedItemsAt(2);
      expect(utilityItems).toHaveLength(2);
      expect(utilityItems[0]).toEqual(
        expect.objectContaining({
          category: ExpenseCategory.UTILITY,
          name: '水费',
          amount: 80,
          periodStart: utc('2026-09-01'),
          periodEnd: utc('2026-09-30'),
        }),
      );
    });

    it('billingFromDate 为 null 时出账原点仍为 startDate（新建合同行为不变）', async () => {
      masterLeasesRepo.findOne.mockResolvedValue(
        buildMasterLease({ nextBillingDate: utc('2025-01-01') }),
      );
      expensesRepo.find.mockResolvedValue([]);
      await service.billExpensesUpTo('ml1', { horizon: utc('2025-01-10') });
      expect(firstSavedItems()).toHaveLength(1);
      expect(expensesRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          billingDate: utc('2024-12-25'),
          periodStart: utc('2025-01-01'),
        }),
      );
    });
  });

  describe('createDepositExpense（独立押金应付账单）', () => {
    it('按合同押金生成 DEPOSIT 账单与押金条目，并回写总额', async () => {
      expensesRepo.findOne.mockResolvedValue(null);
      const masterLease = buildMasterLease();
      const expense = await service.createDepositExpense(
        masterLease,
        undefined as never,
      );
      expect(expensesRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          masterLeaseId: 'ml1',
          source: 'DEPOSIT',
          billingDate: utc('2025-01-01'),
          dueDate: utc('2025-01-01'),
          status: ExpenseStatus.UNPAID,
        }),
      );
      expect(expenseItemsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          expenseId: 'e1',
          category: ExpenseCategory.DEPOSIT,
          name: '付房东押金',
          amount: 3000,
        }),
      );
      expect(paymentsService.refreshExpenseTotals).toHaveBeenCalledWith(
        'e1',
        undefined,
      );
      expect(expense?.id).toBe('e1');
    });

    it('可指定差额（续租结转后仅出未付部分）', async () => {
      expensesRepo.findOne.mockResolvedValue(null);
      await service.createDepositExpense(
        buildMasterLease(),
        undefined as never,
        { amount: 1000 },
      );
      expect(expenseItemsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 1000 }),
      );
    });

    it('金额为 0 或已存在未作废押金账单时不生成', async () => {
      expensesRepo.findOne.mockResolvedValue(null);
      expect(
        await service.createDepositExpense(
          buildMasterLease({ depositAmount: 0 }),
          undefined as never,
        ),
      ).toBeNull();
      expect(expensesRepo.save).not.toHaveBeenCalled();

      expensesRepo.findOne.mockResolvedValue({ id: 'existing' });
      expect(
        await service.createDepositExpense(
          buildMasterLease(),
          undefined as never,
        ),
      ).toEqual({ id: 'existing' });
      expect(expensesRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('generateExpenses', () => {
    it('指定拿房合同不存在时返回空结果（不再抛 404）', async () => {
      masterLeasesRepo.findOne.mockResolvedValue(null);
      const result = await service.generateExpenses({ masterLeaseId: 'ml9' });
      expect(result).toEqual({ masterLeaseCount: 1, expenseIds: [] });
      expect(expensesRepo.save).not.toHaveBeenCalled();
    });

    it('未指定合同时作用域为全部生效合同', async () => {
      const leases = [
        buildMasterLease(),
        buildMasterLease({ id: 'ml2', apartmentId: 'a2' }),
      ];
      masterLeaseQueries.findEffective.mockResolvedValue(leases);
      // billExpensesUpTo 经事务内 masterLeasesRepo 按 id 锁定并读取合同
      masterLeasesRepo.findOne.mockImplementation(
        ({ where }: { where: { id: string } }) =>
          Promise.resolve(leases.find((lease) => lease.id === where.id)),
      );
      expensesRepo.findOne.mockResolvedValue(null);
      const result = await service.generateExpenses({
        today: utc('2025-01-10'),
      });
      expect(masterLeaseQueries.findEffective).toHaveBeenCalledWith();
      expect(result.masterLeaseCount).toBe(2);
      expect(result.expenseIds).toEqual(['e1', 'e2']);
    });
  });

  describe('retryExpenseBilling', () => {
    const pendingExpense = () => ({
      id: 'e1',
      masterLeaseId: 'ml1',
      status: ExpenseStatus.PENDING,
      masterLease: buildMasterLease(),
      items: [
        {
          id: 'i1',
          category: ExpenseCategory.UTILITY,
          name: '水费',
          amount: 0,
          periodStart: utc('2025-01-01'),
          periodEnd: utc('2025-01-31'),
        },
        {
          id: 'i2',
          category: ExpenseCategory.UTILITY,
          name: '电费',
          amount: 0,
          periodStart: utc('2025-01-01'),
          periodEnd: utc('2025-01-31'),
        },
      ],
    });

    it('读数补齐后重算水电金额并置 UNPAID', async () => {
      const expense = pendingExpense();
      expensesRepo.findOne
        .mockResolvedValueOnce(expense)
        .mockResolvedValue({ ...expense, status: ExpenseStatus.UNPAID });
      meterReadingsRepo.findOne
        .mockResolvedValueOnce({ id: 'w1', value: 100 })
        .mockResolvedValueOnce({ id: 'w2', value: 120 })
        .mockResolvedValueOnce({ id: 'p1', value: 500 })
        .mockResolvedValueOnce({ id: 'p2', value: 600 });
      await service.retryExpenseBilling('e1');
      expect(expenseItemsRepo.update).toHaveBeenCalledWith('i1', {
        amount: 80,
      });
      expect(expenseItemsRepo.update).toHaveBeenCalledWith('i2', {
        amount: 80,
      });
      expect(expensesRepo.update).toHaveBeenCalledWith('e1', {
        status: ExpenseStatus.UNPAID,
      });
    });

    it('读数仍不齐时保持原状', async () => {
      expensesRepo.findOne.mockResolvedValue(pendingExpense());
      meterReadingsRepo.findOne.mockResolvedValue(null);
      const result = await service.retryExpenseBilling('e1');
      expect(result.status).toBe(ExpenseStatus.PENDING);
      expect(expenseItemsRepo.update).not.toHaveBeenCalled();
    });

    it('房东直缴（LANDLORD_BILL）合同重试不生效：不查读数、不改条目', async () => {
      expensesRepo.findOne.mockResolvedValue({
        ...pendingExpense(),
        masterLease: buildMasterLease({
          utilityBillingMode: UtilityBillingMode.LANDLORD_BILL,
        }),
      });
      const result = await service.retryExpenseBilling('e1');
      expect(result.status).toBe(ExpenseStatus.PENDING);
      expect(meterReadingsRepo.findOne).not.toHaveBeenCalled();
      expect(expenseItemsRepo.update).not.toHaveBeenCalled();
      expect(expensesRepo.update).not.toHaveBeenCalled();
    });
  });
});
