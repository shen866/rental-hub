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
  let expenseEngine: { calculateBillingPeriods: jest.Mock };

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

  const mockReadingCounts = (
    rows: { masterLeaseId: string; count: string }[],
  ) => {
    meterReadingsRepo.createQueryBuilder.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue(rows),
    });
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
    expenseEngine = { calculateBillingPeriods: jest.fn() };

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
    mockReadingCounts([]);
    const result = await service.listTasks();
    expect(result.items.map((item) => item.masterLeaseId)).toEqual(['ml1']);
    expect(result.total).toBe(1);
  });

  it('返回本合同最新总表读数与公寓名/房东名', async () => {
    masterLeaseQueries.findEffective.mockResolvedValue([
      makeMasterLease('ml1', {
        nextBillingDate: dayjs.utc().add(2, 'day').startOf('day').toDate(),
      }),
    ]);
    // 生产查询按月份倒序返回，首条即最新
    meterReadingsRepo.find.mockResolvedValue([
      reading('ml1', MeterType.WATER, '2025-02', 130),
      reading('ml1', MeterType.WATER, '2025-01', 100),
      reading('ml1', MeterType.POWER, '2025-02', 260),
    ]);
    mockReadingCounts([{ masterLeaseId: 'ml1', count: '3' }]);

    const result = await service.listTasks();
    expect(result.items[0]).toEqual(
      expect.objectContaining({
        masterLeaseId: 'ml1',
        apartmentName: '公寓ml1',
        landlordName: '房东ml1',
        startDate: '2025-01-01',
        lastWaterMonth: '2025-02',
        lastWaterValue: 130,
        lastPowerMonth: '2025-02',
        lastPowerValue: 260,
      }),
    );
  });

  it('按紧急程度排序：缺初始读数 > 任务逾期 > 待抄表 > 本月已抄', async () => {
    const inTwoDays = dayjs.utc().add(2, 'day').startOf('day');
    const currentMonth = dayjs.utc().format('YYYY-MM');
    masterLeaseQueries.findEffective.mockResolvedValue([
      makeMasterLease('mlRead', {
        nextBillingDate: inTwoDays.toDate(),
      }),
      makeMasterLease('mlPending', {
        nextBillingDate: inTwoDays.toDate(),
      }),
      makeMasterLease('mlOverdue', {
        nextBillingDate: dayjs.utc().subtract(1, 'day').startOf('day').toDate(),
      }),
      makeMasterLease('mlMissing', {
        nextBillingDate: dayjs.utc().add(10, 'day').startOf('day').toDate(),
      }),
    ]);
    // mlRead 本月已有本合同水电读数；mlPending/mlOverdue 仅陈年旧读数
    meterReadingsRepo.find.mockResolvedValue([
      reading('mlRead', MeterType.WATER, currentMonth, 15),
      reading('mlRead', MeterType.POWER, currentMonth, 25),
      reading('mlPending', MeterType.WATER, '2000-01', 30),
      reading('mlPending', MeterType.POWER, '2000-01', 40),
      reading('mlOverdue', MeterType.WATER, '2000-01', 50),
      reading('mlOverdue', MeterType.POWER, '2000-01', 60),
    ]);
    mockReadingCounts([
      { masterLeaseId: 'mlRead', count: '2' },
      { masterLeaseId: 'mlPending', count: '2' },
      { masterLeaseId: 'mlOverdue', count: '2' },
    ]);
    // mlOverdue 出账时读数不齐，留下待抄表应付
    expenseRepo.find.mockResolvedValue([
      { id: 'e1', masterLeaseId: 'mlOverdue' },
    ]);

    const result = await service.listTasks();
    expect(result.items.map((item) => item.masterLeaseId)).toEqual([
      'mlMissing',
      'mlOverdue',
      'mlPending',
      'mlRead',
    ]);
    expect(result.items.map((item) => item.readingStatus)).toEqual([
      'MISSING_INITIAL',
      'OVERDUE',
      'PENDING',
      'READ',
    ]);
  });

  it('本月尚未抄表的任务按待抄表展示（首期出账也不例外）', async () => {
    const startDate = dayjs.utc().add(3, 'day').startOf('day');
    masterLeaseQueries.findEffective.mockResolvedValue([
      makeMasterLease('ml1', {
        startDate: startDate.toDate(),
        nextBillingDate: startDate.toDate(),
      }),
    ]);
    meterReadingsRepo.find.mockResolvedValue([]);
    mockReadingCounts([{ masterLeaseId: 'ml1', count: '1' }]);

    const result = await service.listTasks();
    expect(result.items[0]).toEqual(
      expect.objectContaining({ readingStatus: 'PENDING' }),
    );
    expect(expenseEngine.calculateBillingPeriods).not.toHaveBeenCalled();
  });

  it('本月已有本合同水电读数即视为本月已抄（与下次出账日在哪个月无关）', async () => {
    const currentMonth = dayjs.utc().format('YYYY-MM');
    masterLeaseQueries.findEffective.mockResolvedValue([
      makeMasterLease('ml1', {
        nextBillingDate: dayjs.utc().add(2, 'day').startOf('day').toDate(),
      }),
    ]);
    meterReadingsRepo.find.mockResolvedValue([
      reading('ml1', MeterType.WATER, currentMonth, 130),
      reading('ml1', MeterType.POWER, currentMonth, 260),
    ]);
    mockReadingCounts([{ masterLeaseId: 'ml1', count: '2' }]);

    const result = await service.listTasks();
    expect(result.items[0]).toEqual(
      expect.objectContaining({ readingStatus: 'READ' }),
    );
  });
});
