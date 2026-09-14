import { BillingAttempt } from '../../../shared/database/billing-attempt.entity';
import { NotFoundException } from '@nestjs/common';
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
import { MasterLeaseQueryService } from '../../master-leases';
import { ExpenseCategory, ExpenseItem } from '../entities/expense-item.entity';
import { Expense, ExpenseStatus } from '../entities/expense.entity';
import { ExpenseEngineService } from './expense-engine.service';
import { ExpensePaymentsService } from './expense-payments.service';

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
        { provide: MetersService, useValue: metersService },
      ],
    }).compile();
    service = module.get(ExpenseEngineService);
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

  describe('generateExpenseForBillingDate', () => {
    it('幂等：同合同同出账日已有未作废应付则直接返回', async () => {
      expensesRepo.findOne.mockResolvedValue({ id: 'e0' });
      const expense = await service.generateExpenseForBillingDate(
        buildMasterLease(),
        utc('2025-02-01'),
      );
      expect(expense.id).toBe('e0');
      expect(expensesRepo.save).not.toHaveBeenCalled();
    });

    it('首期只含整租租金条目（无水电）', async () => {
      expensesRepo.findOne.mockResolvedValue(null);
      await service.generateExpenseForBillingDate(
        buildMasterLease(),
        utc('2025-01-01'),
      );
      expect(expensesRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: ExpenseStatus.UNPAID }),
      );
      const items = expenseItemsRepo.save.mock.calls[0][0] as Array<
        Partial<ExpenseItem>
      >;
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
      // 条目里不含押金（付房东押金不经应付）
      expect(
        items.some((item) => item.category === ExpenseCategory.OTHER),
      ).toBe(false);
    });

    it('非首期读数齐全时直接计算总表水电金额', async () => {
      expensesRepo.findOne.mockResolvedValue(null);
      meterReadingsRepo.findOne
        .mockResolvedValueOnce({ id: 'w1', value: 100 })
        .mockResolvedValueOnce({ id: 'w2', value: 120 })
        .mockResolvedValueOnce({ id: 'p1', value: 500 })
        .mockResolvedValueOnce({ id: 'p2', value: 600 });
      await service.generateExpenseForBillingDate(
        buildMasterLease(),
        utc('2025-02-01'),
      );
      expect(expensesRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: ExpenseStatus.UNPAID }),
      );
      const items = expenseItemsRepo.save.mock.calls[0][0] as Array<
        Partial<ExpenseItem>
      >;
      expect(items).toHaveLength(3);
      expect(items[1]).toEqual(
        expect.objectContaining({
          category: ExpenseCategory.UTILITY,
          name: '水费',
          amount: 80, // 20 吨 × 4
          periodStart: utc('2025-01-01'),
          periodEnd: utc('2025-01-31'),
        }),
      );
      expect(items[2]).toEqual(
        expect.objectContaining({
          category: ExpenseCategory.UTILITY,
          name: '电费',
          amount: 80, // 100 度 × 0.8
        }),
      );
      expect(paymentsService.refreshExpenseTotals).toHaveBeenCalledWith(
        'e1',
        undefined,
      );
    });

    it('总表读数不齐时置 PENDING，水电条目金额为 0', async () => {
      expensesRepo.findOne.mockResolvedValue(null);
      meterReadingsRepo.findOne.mockResolvedValue(null);
      await service.generateExpenseForBillingDate(
        buildMasterLease(),
        utc('2025-02-01'),
      );
      expect(expensesRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: ExpenseStatus.PENDING }),
      );
      const items = expenseItemsRepo.save.mock.calls[0][0] as Array<
        Partial<ExpenseItem>
      >;
      expect(items[1]).toEqual(
        expect.objectContaining({ name: '水费', amount: 0 }),
      );
      expect(items[2]).toEqual(
        expect.objectContaining({ name: '电费', amount: 0 }),
      );
    });

    it('房东直缴（LANDLORD_BILL）：不读表，水电条目金额 0 且置 PENDING 占位', async () => {
      expensesRepo.findOne.mockResolvedValue(null);
      await service.generateExpenseForBillingDate(
        buildMasterLease({
          utilityBillingMode: UtilityBillingMode.LANDLORD_BILL,
        }),
        utc('2025-02-01'),
      );
      expect(metersService.findApartmentMeter).not.toHaveBeenCalled();
      expect(meterReadingsRepo.findOne).not.toHaveBeenCalled();
      expect(expensesRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: ExpenseStatus.PENDING }),
      );
      const items = expenseItemsRepo.save.mock.calls[0][0] as Array<
        Partial<ExpenseItem>
      >;
      expect(items).toHaveLength(3);
      expect(items[1]).toEqual(
        expect.objectContaining({ name: '水费', amount: 0 }),
      );
      expect(items[2]).toEqual(
        expect.objectContaining({ name: '电费', amount: 0 }),
      );
    });
  });

  describe('generateMasterLeaseExpenses', () => {
    it('DRAFT / RENEWED / TERMINATED 不出应付', async () => {
      for (const status of [
        MasterLeaseStatus.DRAFT,
        MasterLeaseStatus.RENEWED,
        MasterLeaseStatus.TERMINATED,
      ]) {
        expect(
          await service.generateMasterLeaseExpenses(
            buildMasterLease({ status }),
          ),
        ).toEqual([]);
      }
      expect(expensesRepo.save).not.toHaveBeenCalled();
    });

    it('EXPIRED（生效）合同继续出账', async () => {
      expensesRepo.findOne.mockResolvedValue(null);
      meterReadingsRepo.findOne.mockResolvedValue(null);
      const expenses = await service.generateMasterLeaseExpenses(
        buildMasterLease({
          status: MasterLeaseStatus.EXPIRED,
          startDate: utc('2025-10-01'),
        }),
        { today: utc('2025-11-15') },
      );
      expect(expenses).toHaveLength(2);
    });

    it('onlyCurrentPeriod 只生成最后一个出账日的应付', async () => {
      expensesRepo.findOne.mockResolvedValue(null);
      meterReadingsRepo.findOne.mockResolvedValue(null);
      const expenses = await service.generateMasterLeaseExpenses(
        buildMasterLease({ startDate: utc('2025-10-01') }),
        { today: utc('2025-12-15'), onlyCurrentPeriod: true },
      );
      expect(expenses).toHaveLength(1);
      expect(expenses[0].billingDate).toEqual(utc('2025-12-01'));
    });
  });

  describe('generateExpenses', () => {
    it('指定拿房合同不存在时抛出 404', async () => {
      masterLeaseQueries.findById.mockResolvedValue(null);
      await expect(
        service.generateExpenses({ masterLeaseId: 'ml9' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('未指定合同时作用域为全部生效合同', async () => {
      masterLeaseQueries.findEffective.mockResolvedValue([
        buildMasterLease(),
        buildMasterLease({ id: 'ml2', apartmentId: 'a2' }),
      ]);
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
