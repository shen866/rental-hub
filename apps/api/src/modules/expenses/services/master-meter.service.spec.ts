import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { MeterType } from '../../apartments/entities/meter.entity';
import { MetersService } from '../../apartments';
import { MeterReading } from '../../bills/entities/meter-reading.entity';
import {
  MasterLease,
  UtilityBillingMode,
} from '../../master-leases/entities/master-lease.entity';
import { MasterLeaseQueryService } from '../../master-leases';
import { Expense } from '../entities/expense.entity';
import { ExpenseEngineService } from './expense-engine.service';
import { MasterMeterService } from './master-meter.service';

dayjs.extend(utc);

describe('MasterMeterService listTasks', () => {
  let service: MasterMeterService;
  let meterReadingsRepo: {
    find: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let expenseRepo: { find: jest.Mock };
  let masterLeaseQueries: { findEffective: jest.Mock };
  let metersService: { findApartmentMeter: jest.Mock };
  let expenseEngine: {
    calculateBillingPeriods: jest.Mock;
    getRequiredReadingMonths: jest.Mock;
  };

  const makeMasterLease = (
    id: string,
    overrides: Partial<MasterLease> = {},
  ): MasterLease =>
    ({
      id,
      apartmentId: `apt-${id}`,
      startDate: '2025-01-01',
      endDate: '2027-01-01',
      rentCycle: 'MONTHLY',
      utilityBillingMode: UtilityBillingMode.METERED,
      status: 'ACTIVE',
      nextBillingDate: null,
      apartment: { id: `apt-${id}`, name: `公寓${id}` },
      landlord: { id: `ld-${id}`, name: `房东${id}` },
      ...overrides,
    }) as MasterLease;

  /** 总表读数构造：月份归属、按拿房合同归属 */
  const reading = (
    masterLeaseId: string,
    type: MeterType,
    month: string,
    value: number,
  ) => ({
    id: `${masterLeaseId}-${type}-${month}`,
    meterId: `meter-apt-${masterLeaseId}-${type}`,
    masterLeaseId,
    month: new Date(`${month}-01T00:00:00Z`),
    value,
  });

  const startOfThisMonth = dayjs.utc().startOf('month');
  const monthAt = (offset: number) =>
    startOfThisMonth.add(offset, 'month').format('YYYY-MM');
  /** 应抄月份：月首即该月出账日，偏移为负即已逾期 */
  const requiredAt = (offset: number) => ({
    month: startOfThisMonth.add(offset, 'month').toDate(),
    billingDate: startOfThisMonth.add(offset, 'month').toDate(),
  });
  const mockRequired = (
    byLease: Record<string, ReturnType<typeof requiredAt>[]>,
  ) => {
    expenseEngine.getRequiredReadingMonths.mockImplementation(
      (masterLease: { id: string }) => byLease[masterLease.id] ?? [],
    );
  };

  beforeEach(async () => {
    meterReadingsRepo = {
      find: jest.fn().mockResolvedValue([]),
      createQueryBuilder: jest.fn(),
    };
    expenseRepo = { find: jest.fn().mockResolvedValue([]) };
    masterLeaseQueries = { findEffective: jest.fn().mockResolvedValue([]) };
    metersService = {
      findApartmentMeter: jest.fn((_apartmentId: string, type: MeterType) =>
        Promise.resolve({
          id: `meter-${_apartmentId}-${type}`,
          apartmentId: _apartmentId,
          type,
        }),
      ),
    };
    expenseEngine = {
      calculateBillingPeriods: jest.fn(),
      getRequiredReadingMonths: jest.fn().mockReturnValue([]),
    };

    const repoMap = new Map<unknown, unknown>([
      [MeterReading, meterReadingsRepo],
      [Expense, expenseRepo],
    ]);
    const dataSource = {
      getRepository: jest.fn((entity) => repoMap.get(entity)),
      transaction: jest.fn((cb: (manager: unknown) => unknown) =>
        cb({ getRepository: (entity: unknown) => repoMap.get(entity) }),
      ),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        MasterMeterService,
        { provide: DataSource, useValue: dataSource },
        { provide: MasterLeaseQueryService, useValue: masterLeaseQueries },
        { provide: MetersService, useValue: metersService },
        { provide: ExpenseEngineService, useValue: expenseEngine },
      ],
    }).compile();
    service = moduleRef.get(MasterMeterService);
  });

  it('房东直缴（无需抄表）合同不进入任务列表', async () => {
    masterLeaseQueries.findEffective.mockResolvedValue([
      makeMasterLease('ml1'),
      makeMasterLease('ml2', {
        utilityBillingMode: UtilityBillingMode.LANDLORD_BILL,
      }),
    ]);
    mockRequired({ ml1: [requiredAt(-1)] });

    const result = await service.listTasks();
    expect(result.items.map((item) => item.masterLeaseId)).toEqual(['ml1']);
    expect(result.total).toBe(1);
  });

  it('每个应抄月份一条任务，已抄月份不再出现，并展示上一期读数', async () => {
    masterLeaseQueries.findEffective.mockResolvedValue([
      makeMasterLease('ml1'),
    ]);
    // 生产查询按月份倒序返回
    meterReadingsRepo.find.mockResolvedValue([
      reading('ml1', MeterType.WATER, monthAt(-2), 130),
      reading('ml1', MeterType.POWER, monthAt(-2), 260),
    ]);
    mockRequired({ ml1: [requiredAt(-2), requiredAt(-1)] });

    const result = await service.listTasks();
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toEqual(
      expect.objectContaining({
        taskId: `ml1:${monthAt(-1)}`,
        masterLeaseId: 'ml1',
        apartmentName: '公寓ml1',
        landlordName: '房东ml1',
        month: monthAt(-1),
        previousWaterMonth: monthAt(-2),
        previousWaterValue: 130,
        previousPowerMonth: monthAt(-2),
        previousPowerValue: 260,
      }),
    );
  });

  it('按紧急程度排序：缺初始读数 > 任务逾期 > 待抄表', async () => {
    masterLeaseQueries.findEffective.mockResolvedValue([
      makeMasterLease('mlPending'),
      makeMasterLease('mlOverdue'),
      makeMasterLease('mlMissing'),
    ]);
    meterReadingsRepo.find.mockResolvedValue([
      reading('mlOverdue', MeterType.WATER, '2000-01', 50),
      reading('mlOverdue', MeterType.POWER, '2000-01', 60),
      reading('mlPending', MeterType.WATER, '2000-01', 30),
      reading('mlPending', MeterType.POWER, '2000-01', 40),
    ]);
    const dueToday = {
      month: startOfThisMonth.toDate(),
      billingDate: dayjs.utc().startOf('day').toDate(),
    };
    mockRequired({
      mlMissing: [requiredAt(-1)],
      mlOverdue: [requiredAt(-1)],
      mlPending: [dueToday],
    });

    const result = await service.listTasks();
    expect(result.items.map((item) => item.masterLeaseId)).toEqual([
      'mlMissing',
      'mlOverdue',
      'mlPending',
    ]);
    expect(result.items.map((item) => item.readingStatus)).toEqual([
      'MISSING_INITIAL',
      'OVERDUE',
      'PENDING',
    ]);
  });

  it('默认只列已到期任务，upcomingDays 额外列入未到期任务', async () => {
    masterLeaseQueries.findEffective.mockResolvedValue([
      makeMasterLease('ml1'),
    ]);
    meterReadingsRepo.find.mockResolvedValue([]);
    mockRequired({ ml1: [requiredAt(-1), requiredAt(1)] });

    const dueOnly = await service.listTasks();
    expect(dueOnly.items.map((item) => item.month)).toEqual([monthAt(-1)]);

    const withWindow = await service.listTasks({ upcomingDays: 60 });
    expect(withWindow.items.map((item) => item.month)).toEqual([
      monthAt(-1),
      monthAt(1),
    ]);
  });

  it('masterLeaseId 深链定位单个合同', async () => {
    masterLeaseQueries.findEffective.mockResolvedValue([
      makeMasterLease('ml1'),
      makeMasterLease('ml2'),
    ]);
    meterReadingsRepo.find.mockResolvedValue([]);
    mockRequired({ ml1: [requiredAt(-1)], ml2: [requiredAt(-1)] });

    const result = await service.listTasks({ masterLeaseId: 'ml2' });
    expect(result.items.map((item) => item.masterLeaseId)).toEqual(['ml2']);
  });

  it('待抄表应付反查：出账日历外的缺失月份也生成补录任务', async () => {
    const masterLease = makeMasterLease('ml1');
    expenseRepo.find.mockResolvedValue([
      {
        id: 'e1',
        masterLeaseId: 'ml1',
        billingDate: startOfThisMonth.toDate(),
        masterLease,
      },
    ]);
    meterReadingsRepo.find.mockResolvedValue([]);
    mockRequired({});

    const result = await service.listTasks();
    expect(result.items.map((item) => item.month)).toEqual([
      monthAt(-1),
      monthAt(0),
    ]);
    expect(result.items.every((item) => item.masterLeaseId === 'ml1')).toBe(
      true,
    );
  });

  it('待抄表应付读数已齐时不额外生成任务', async () => {
    const masterLease = makeMasterLease('ml1');
    expenseRepo.find.mockResolvedValue([
      {
        id: 'e1',
        masterLeaseId: 'ml1',
        billingDate: startOfThisMonth.toDate(),
        masterLease,
      },
    ]);
    meterReadingsRepo.find.mockResolvedValue([
      reading('ml1', MeterType.WATER, monthAt(-1), 100),
      reading('ml1', MeterType.POWER, monthAt(-1), 200),
      reading('ml1', MeterType.WATER, monthAt(0), 90),
      reading('ml1', MeterType.POWER, monthAt(0), 180),
    ]);
    mockRequired({});

    await expect(service.listTasks()).resolves.toEqual({
      items: [],
      total: 0,
    });
  });

  it('无生效合同时返回空列表', async () => {
    await expect(service.listTasks()).resolves.toEqual({
      items: [],
      total: 0,
    });
    expect(meterReadingsRepo.find).not.toHaveBeenCalled();
  });
});
