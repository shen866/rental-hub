import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { DataSource } from 'typeorm';
import { Meter, MeterType } from '../../apartments/entities/meter.entity';
import { MetersService } from '../../apartments';
import { Room } from '../../apartments/entities/room.entity';
import { LeaseStatus } from '../../leases/entities/lease.entity';
import { LeaseQueryService } from '../../leases';
import { BillingEngineService } from './billing-engine.service';
import { Bill, BillStatus } from '../entities/bill.entity';
import { BillItem } from '../entities/bill-item.entity';
import { MeterReading } from '../entities/meter-reading.entity';
import { MeterReadingsService } from './meter-readings.service';

dayjs.extend(utc);

type RepoMock = {
  find: jest.Mock;
  findAndCount: jest.Mock;
  findOne: jest.Mock;
  findOneOrFail: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
  update: jest.Mock;
  delete: jest.Mock;
  createQueryBuilder: jest.Mock;
};

const createRepoMock = (): RepoMock => ({
  find: jest.fn(),
  findAndCount: jest.fn(),
  findOne: jest.fn(),
  findOneOrFail: jest.fn().mockResolvedValue({ initialValue: 0 }),
  create: jest.fn((data) => data),
  save: jest.fn((data) => Promise.resolve(data)),
  update: jest.fn(),
  delete: jest.fn(),
  createQueryBuilder: jest.fn(),
});

describe('MeterReadingsService', () => {
  let service: MeterReadingsService;
  let meterReadingsRepo: RepoMock;
  let meterRepo: RepoMock;
  let roomsRepo: RepoMock;
  let billsRepo: RepoMock;
  let billItemsRepo: RepoMock;
  let billingEngine: {
    retryBillBilling: jest.Mock;
    recalculateRoomUtilityBills: jest.Mock;
    getNextBillingDate: jest.Mock;
    calculateBillingPeriods: jest.Mock;
    billUpTo: jest.Mock;
  };
  let leaseQueryService: {
    findByRoomOnDate: jest.Mock;
    findActivePaginated: jest.Mock;
  };
  let metersService: { findOrCreateRoomMeter: jest.Mock };

  const room = {
    id: 'r1',
    apartmentId: 'a1',
    roomNo: '101',
    apartment: { id: 'a1', name: '公寓A' },
  };
  const input = {
    roomId: 'r1',
    readingDate: '2025-02-01',
    waterValue: 130,
    powerValue: 260,
    note: '二月初抄表',
  };

  beforeEach(async () => {
    meterReadingsRepo = createRepoMock();
    meterRepo = createRepoMock();
    roomsRepo = createRepoMock();
    billsRepo = createRepoMock();
    billItemsRepo = createRepoMock();
    billingEngine = {
      retryBillBilling: jest.fn(),
      recalculateRoomUtilityBills: jest.fn().mockResolvedValue([]),
      getNextBillingDate: jest.fn().mockReturnValue(null),
      calculateBillingPeriods: jest.fn(),
      billUpTo: jest.fn().mockResolvedValue({ billIds: [] }),
    };
    leaseQueryService = {
      findByRoomOnDate: jest.fn(),
      findActivePaginated: jest.fn(),
    };
    metersService = {
      findOrCreateRoomMeter: jest.fn((_roomId, type: MeterType) =>
        Promise.resolve({
          id: type === MeterType.WATER ? 'mw1' : 'mp1',
          multiplier: 1,
        }),
      ),
    };

    const repoMap = new Map<unknown, RepoMock>([
      [MeterReading, meterReadingsRepo],
      [Meter, meterRepo],
      [Room, roomsRepo],
      [Bill, billsRepo],
      [BillItem, billItemsRepo],
    ]);
    const dataSource = {
      getRepository: jest.fn((entity) => repoMap.get(entity)),
      transaction: jest.fn((cb: (manager: unknown) => unknown) =>
        cb({ getRepository: (entity: unknown) => repoMap.get(entity) }),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MeterReadingsService,
        { provide: DataSource, useValue: dataSource },
        { provide: BillingEngineService, useValue: billingEngine },
        { provide: LeaseQueryService, useValue: leaseQueryService },
        { provide: MetersService, useValue: metersService },
      ],
    }).compile();
    service = module.get(MeterReadingsService);
  });

  describe('record', () => {
    it('房间不存在时抛出 404', async () => {
      roomsRepo.findOne.mockResolvedValue(null);
      await expect(service.record(input)).rejects.toThrow(NotFoundException);
    });

    it('同房间同日期录入水电两条读数，并关联当日生效租约', async () => {
      roomsRepo.findOne.mockResolvedValue(room);
      leaseQueryService.findByRoomOnDate.mockResolvedValue({
        id: 'l1',
        roomId: 'r1',
      });
      billsRepo.find.mockResolvedValue([]);
      await service.record(input);
      expect(meterReadingsRepo.save).toHaveBeenCalledTimes(2);
      expect(meterReadingsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          meterId: 'mw1',
          leaseId: 'l1',
          value: 130,
          readingDate: new Date('2025-02-01T00:00:00Z'),
        }),
      );
      expect(meterReadingsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          meterId: 'mp1',
          value: 260,
        }),
      );
    });

    it('无生效租约时读数 leaseId 为空', async () => {
      roomsRepo.findOne.mockResolvedValue(room);
      leaseQueryService.findByRoomOnDate.mockResolvedValue(null);
      billsRepo.find.mockResolvedValue([]);
      const result = await service.record(input);
      expect(meterReadingsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ leaseId: null }),
      );
      expect(result.lease).toBeNull();
    });

    it('录入后自动重试该房间的待抄表账单', async () => {
      roomsRepo.findOne.mockResolvedValue(room);
      leaseQueryService.findByRoomOnDate.mockResolvedValue({ id: 'l1' });
      billsRepo.find.mockResolvedValue([{ id: 'b1' }, { id: 'b2' }]);
      billingEngine.retryBillBilling
        .mockResolvedValueOnce({ id: 'b1', status: BillStatus.UNPAID })
        .mockRejectedValueOnce(new Error('读数倒退'));
      const result = await service.record(input);
      expect(billingEngine.retryBillBilling).toHaveBeenCalledTimes(2);
      expect(billingEngine.retryBillBilling).toHaveBeenCalledWith('b1');
      expect(result.pendingBillCount).toBe(2);
      expect(result.completedBillIds).toEqual(['b1']);
      // 非导入租约走账单重试，不需要接续出账
      expect(billingEngine.billUpTo).not.toHaveBeenCalled();
    });

    it('导入租约抄表后立即接续出账', async () => {
      roomsRepo.findOne.mockResolvedValue(room);
      leaseQueryService.findByRoomOnDate.mockResolvedValue({
        id: 'l1',
        importHandover: { managementStatus: 'MANAGED', rentFrom: '2025-02-01' },
      });
      billsRepo.find.mockResolvedValue([]);
      await service.record(input);
      expect(billingEngine.billUpTo).toHaveBeenCalledWith('l1');
    });
  });

  describe('correct', () => {
    const reading = (overrides: Record<string, unknown> = {}) => ({
      id: 'mr1',
      meterId: 'mw1',
      meter: { id: 'mw1', roomId: 'r1' },
      leaseId: 'l1',
      readingDate: new Date('2025-02-01T00:00:00Z'),
      value: 130,
      usageOffset: 0,
      transition: null,
      masterLeaseId: null,
      ...overrides,
    });

    it('未提供任何修改项时抛出 400', async () => {
      await expect(
        service.correct('mr1', { reason: '录错' }, 'u1'),
      ).rejects.toThrow('请至少修改读数或抄表日期');
      expect(meterReadingsRepo.findOne).not.toHaveBeenCalled();
    });

    it('非房间分表读数（总表）拒绝更正', async () => {
      meterReadingsRepo.findOne.mockResolvedValueOnce(
        reading({ meter: { id: 'ma1' }, masterLeaseId: 'ml1', leaseId: null }),
      );
      await expect(
        service.correct('mr1', { value: 100, reason: '录错' }, 'u1'),
      ).rejects.toThrow('仅房间分表读数支持更正');
    });

    it('换表/回零衔接记录拒绝更正', async () => {
      const withTransition = reading({ transition: { kind: 'RESET' } });
      meterReadingsRepo.findOne
        .mockResolvedValueOnce(withTransition)
        .mockResolvedValueOnce(withTransition);
      await expect(
        service.correct('mr1', { value: 100, reason: '录错' }, 'u1'),
      ).rejects.toThrow('换表/回零衔接记录不支持直接更正');
    });

    it('目标日期已有读数时拒绝更正', async () => {
      meterReadingsRepo.findOne
        .mockResolvedValueOnce(reading())
        .mockResolvedValueOnce(reading())
        .mockResolvedValueOnce({ id: 'dup', value: 1 });
      leaseQueryService.findByRoomOnDate.mockResolvedValue(null);
      await expect(
        service.correct(
          'mr1',
          { readingDate: '2025-02-03', reason: '录错' },
          'u1',
        ),
      ).rejects.toThrow('该表在目标日期已有读数');
    });

    it('更正后读数小于上一期时拒绝更正', async () => {
      meterReadingsRepo.findOne
        .mockResolvedValueOnce(reading())
        .mockResolvedValueOnce(reading())
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 'p1', value: 400, usageOffset: 0 });
      leaseQueryService.findByRoomOnDate.mockResolvedValue(null);
      await expect(
        service.correct('mr1', { value: 300, reason: '录错' }, 'u1'),
      ).rejects.toThrow('不能小于上一期累计读数 400');
    });

    it('更正读数/日期并留痕，同时重算该房间受影响账单', async () => {
      const target = reading();
      meterReadingsRepo.findOne
        .mockResolvedValueOnce(target)
        .mockResolvedValueOnce(target)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null);
      meterReadingsRepo.findOneOrFail.mockResolvedValue(target);
      leaseQueryService.findByRoomOnDate.mockResolvedValue({ id: 'l1' });
      billingEngine.recalculateRoomUtilityBills.mockResolvedValue(['b1', 'b2']);

      const result = await service.correct(
        'mr1',
        { value: 125, readingDate: '2025-02-02', reason: '末位多录一个 0' },
        'u1',
      );

      expect(leaseQueryService.findByRoomOnDate).toHaveBeenCalledWith(
        'r1',
        new Date('2025-02-02T00:00:00Z'),
      );
      expect(meterReadingsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          value: 125,
          readingDate: new Date('2025-02-02T00:00:00Z'),
          leaseId: 'l1',
          correctedById: 'u1',
          correctionNote: '末位多录一个 0',
          previousValue: 130,
        }),
      );
      expect(billingEngine.recalculateRoomUtilityBills).toHaveBeenCalledWith(
        'r1',
        expect.objectContaining({ getRepository: expect.any(Function) }),
        { reason: '末位多录一个 0', userId: 'u1' },
      );
      expect(result.recalculatedBillIds).toEqual(['b1', 'b2']);
    });
  });

  describe('recordBatch', () => {
    const batchInput = (overrides = {}) => ({
      readings: [input, { ...input, roomId: 'r2' }],
      ...overrides,
    });

    it('全部成功时逐房间返回成功结果', async () => {
      roomsRepo.findOne.mockResolvedValue(room);
      leaseQueryService.findByRoomOnDate.mockResolvedValue({ id: 'l1' });
      billsRepo.find.mockResolvedValue([]);
      const results = await service.recordBatch(batchInput());
      expect(results).toEqual([
        { roomId: 'r1', success: true },
        { roomId: 'r2', success: true },
      ]);
      expect(meterReadingsRepo.save).toHaveBeenCalledTimes(4);
    });

    it('单个房间失败只标记该条，不影响其他房间', async () => {
      roomsRepo.findOne.mockResolvedValueOnce(room).mockResolvedValueOnce(null);
      leaseQueryService.findByRoomOnDate.mockResolvedValue({ id: 'l1' });
      billsRepo.find.mockResolvedValue([]);
      const results = await service.recordBatch(batchInput());
      expect(results).toHaveLength(2);
      expect(results[0]).toEqual({ roomId: 'r1', success: true });
      expect(results[1]).toEqual({
        roomId: 'r2',
        success: false,
        error: '房间不存在',
      });
      expect(meterReadingsRepo.save).toHaveBeenCalledTimes(2);
    });

    it('非业务异常整体上抛', async () => {
      roomsRepo.findOne.mockRejectedValue(new Error('数据库连接失败'));
      await expect(service.recordBatch(batchInput())).rejects.toThrow(
        '数据库连接失败',
      );
    });
  });

  describe('list', () => {
    it('按条件查询抄表记录', async () => {
      meterReadingsRepo.findAndCount.mockResolvedValue([[{ id: 'm1' }], 1]);
      const result = await service.list({
        roomId: 'r1',
        meterType: MeterType.WATER,
        startDate: '2025-01-01',
        endDate: '2025-02-01',
      });
      const call = meterReadingsRepo.findAndCount.mock.calls[0][0];
      expect(call.where.meter.roomId).toBe('r1');
      expect(call.where.meter.type).toBe(MeterType.WATER);
      expect(call.where.readingDate).toBeDefined();
      expect(call.order).toEqual({ readingDate: 'DESC' });
      expect(result.items).toHaveLength(1);
      expect(result.total).toBe(1);
    });

    it('按公寓过滤（经房间关联）', async () => {
      meterReadingsRepo.findAndCount.mockResolvedValue([[], 0]);
      await service.list({ apartmentId: 'a1' });
      expect(meterReadingsRepo.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            meter: { room: { apartmentId: 'a1' } },
          }),
        }),
      );
    });
  });

  describe('listRooms', () => {
    /** listRooms 走分页查询，统一包装为 { items, total } */
    const paged = <T>(items: T[]) => ({ items, total: items.length });

    const makeLease = (id: string, roomNo: string) => ({
      id,
      roomId: `room-${id}`,
      tenantId: 't1',
      status: LeaseStatus.ACTIVE,
      startDate: '2025-01-01',
      room: {
        id: `room-${id}`,
        roomNo,
        apartmentId: 'a1',
        apartment: { name: '公寓A' },
      },
    });

    /** 水电读数构造：同一房间同表计按日期倒序即为列表语义下的最新读数 */
    const reading = (
      leaseId: string,
      type: MeterType,
      readingDate: string,
      value: number,
    ) => ({
      id: `${leaseId}-${type}-${readingDate}`,
      meter: { roomId: `room-${leaseId}`, type },
      readingDate: new Date(`${readingDate}T00:00:00Z`),
      value,
    });

    /** mock 租约归属读数条数统计（缺初始读数判定） */
    const mockReadingCounts = (rows: { leaseId: string; count: string }[]) => {
      meterReadingsRepo.createQueryBuilder.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        groupBy: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue(rows),
      });
    };

    /** mock 月度账期：postpaid = [出账日 - 1 月, 出账日 - 1 天] */
    const mockMonthlyPeriods = () => {
      billingEngine.calculateBillingPeriods.mockImplementation(
        (_lease: unknown, billingDate: Date) => ({
          prepaid: { start: billingDate, end: billingDate },
          postpaid: {
            start: dayjs.utc(billingDate).subtract(1, 'month').toDate(),
            end: dayjs.utc(billingDate).subtract(1, 'day').toDate(),
          },
        }),
      );
    };

    /** 导入租约夹具：水电均按表计费并登记迁入起算读数 */
    const makeImportedLease = (id: string, roomNo: string) => ({
      ...makeLease(id, roomNo),
      importHandover: {
        rentFrom: '2025-09-15',
        managementStatus: 'MANAGED',
        waterBillingMode: 'METERED',
        powerBillingMode: 'METERED',
        waterReadingId: `${id}-wr`,
        powerReadingId: `${id}-pr`,
      },
    });

    /** mock 导入租约已出的水电接续账单终点 */
    const mockUtilityBillEnds = (
      rows: { leaseId: string; name: string; periodEnd: Date }[],
    ) => {
      billItemsRepo.createQueryBuilder.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        innerJoin: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        groupBy: jest.fn().mockReturnThis(),
        addGroupBy: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue(rows),
      });
    };

    /** mock 起算读数查询：先列表读数、后起算读数（同 repo 两次 find） */
    const mockReadingsWithBaselines = (
      list: ReturnType<typeof reading>[],
      baselineDate: Date,
      leaseId = 'l1',
    ) => {
      meterReadingsRepo.find.mockResolvedValueOnce(list).mockResolvedValueOnce([
        { id: `${leaseId}-wr`, readingDate: baselineDate },
        { id: `${leaseId}-pr`, readingDate: baselineDate },
      ]);
    };

    it('返回各房间最新水电读数，无读数房间为 null', async () => {
      leaseQueryService.findActivePaginated.mockResolvedValue(
        paged([makeLease('l1', '101'), makeLease('l2', '102')]),
      );
      meterReadingsRepo.find.mockResolvedValue([
        reading('l1', MeterType.WATER, '2025-02-01', 130),
        reading('l1', MeterType.WATER, '2025-01-01', 100),
        reading('l1', MeterType.POWER, '2025-02-01', 260),
      ]);
      mockReadingCounts([]);
      const result = await service.listRooms({});
      expect(leaseQueryService.findActivePaginated).toHaveBeenCalledWith({});
      expect(result.items).toHaveLength(2);
      expect(result.total).toBe(2);
      expect(result.items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            leaseId: 'l1',
            roomNo: '101',
            apartmentName: '公寓A',
            lastWaterValue: 130,
            lastPowerValue: 260,
          }),
          expect.objectContaining({
            leaseId: 'l2',
            lastWaterReadingDate: null,
            lastWaterValue: null,
            lastPowerReadingDate: null,
            lastPowerValue: null,
          }),
        ]),
      );
    });

    it('按紧急程度排序：缺初始读数 > 任务逾期 > 待抄表 > 本月已抄', async () => {
      const inTwoDays = dayjs.utc().add(2, 'day').startOf('day');
      const periodStart = inTwoDays.subtract(1, 'month');
      leaseQueryService.findActivePaginated.mockResolvedValue(
        paged([
          makeLease('lRead', '201'),
          makeLease('lPending', '202'),
          makeLease('lOverdue', '203'),
          makeLease('lMissing', '204'),
        ]),
      );
      // lRead：本期水电各两条（期初 + 期末前）读数齐全；lPending 仅历史读数；lOverdue 仅历史读数
      // 生产查询按抄表日期倒序返回，夹具保持同一顺序（最新在前）
      meterReadingsRepo.find.mockResolvedValue([
        reading(
          'lRead',
          MeterType.WATER,
          inTwoDays.subtract(2, 'day').format('YYYY-MM-DD'),
          15,
        ),
        reading(
          'lRead',
          MeterType.POWER,
          inTwoDays.subtract(2, 'day').format('YYYY-MM-DD'),
          25,
        ),
        reading('lRead', MeterType.WATER, periodStart.format('YYYY-MM-DD'), 10),
        reading('lRead', MeterType.POWER, periodStart.format('YYYY-MM-DD'), 20),
        reading('lPending', MeterType.WATER, '2025-01-05', 30),
        reading('lPending', MeterType.POWER, '2025-01-05', 40),
        reading('lOverdue', MeterType.WATER, '2025-01-05', 50),
        reading('lOverdue', MeterType.POWER, '2025-01-05', 60),
      ]);
      mockReadingCounts([
        { leaseId: 'lRead', count: '4' },
        { leaseId: 'lPending', count: '2' },
        { leaseId: 'lOverdue', count: '2' },
      ]);
      mockMonthlyPeriods();
      billingEngine.getNextBillingDate.mockImplementation(
        (lease: { id: string }) => {
          if (lease.id === 'lRead' || lease.id === 'lPending')
            return inTwoDays.toDate();
          if (lease.id === 'lOverdue')
            return dayjs.utc().subtract(1, 'day').startOf('day').toDate();
          return dayjs.utc().add(10, 'day').startOf('day').toDate();
        },
      );

      const result = await service.listRooms({});
      expect(result.items.map((item) => item.leaseId)).toEqual([
        'lMissing',
        'lOverdue',
        'lPending',
        'lRead',
      ]);
      expect(result.items.map((item) => item.readingStatus)).toEqual([
        'MISSING_INITIAL',
        'OVERDUE',
        'PENDING',
        'READ',
      ]);
      expect(result.items[3]).toEqual(
        expect.objectContaining({ readingsReady: true }),
      );
    });

    it('出账日当天读数未齐按待抄表展示，不算逾期', async () => {
      leaseQueryService.findActivePaginated.mockResolvedValue(
        paged([makeLease('l1', '101')]),
      );
      meterReadingsRepo.find.mockResolvedValue([
        reading('l1', MeterType.WATER, '2025-01-05', 10),
        reading('l1', MeterType.POWER, '2025-01-05', 20),
      ]);
      mockReadingCounts([{ leaseId: 'l1', count: '2' }]);
      mockMonthlyPeriods();
      billingEngine.getNextBillingDate.mockReturnValue(
        dayjs.utc().startOf('day').toDate(),
      );

      const result = await service.listRooms({});
      expect(result.items[0]).toEqual(
        expect.objectContaining({
          readingStatus: 'PENDING',
          readingsReady: false,
        }),
      );
    });

    it('出账日当天抄表即视为本月已抄，抄表日在出账日前后不参与判定', async () => {
      const today = dayjs.utc().startOf('day');
      leaseQueryService.findActivePaginated.mockResolvedValue(
        paged([makeLease('l1', '101')]),
      );
      meterReadingsRepo.find.mockResolvedValue([
        reading('l1', MeterType.WATER, today.format('YYYY-MM-DD'), 12),
        reading('l1', MeterType.POWER, today.format('YYYY-MM-DD'), 22),
      ]);
      mockReadingCounts([{ leaseId: 'l1', count: '2' }]);
      mockMonthlyPeriods();
      billingEngine.getNextBillingDate.mockReturnValue(today.toDate());

      const result = await service.listRooms({});
      expect(result.items[0]).toEqual(
        expect.objectContaining({ readingStatus: 'READ', readingsReady: true }),
      );
    });

    it('导入租约最新读数晚于起算读数即视为已抄（起算读数即上期出账读数）', async () => {
      const today = dayjs.utc().startOf('day');
      const baselineDate = today.subtract(30, 'day').toDate();
      leaseQueryService.findActivePaginated.mockResolvedValue(
        paged([makeImportedLease('l1', '101')]),
      );
      mockReadingsWithBaselines(
        [
          reading('l1', MeterType.WATER, today.format('YYYY-MM-DD'), 12),
          reading('l1', MeterType.POWER, today.format('YYYY-MM-DD'), 22),
        ],
        baselineDate,
      );
      mockReadingCounts([{ leaseId: 'l1', count: '2' }]);
      mockUtilityBillEnds([]);
      billingEngine.getNextBillingDate.mockReturnValue(today.toDate());

      const result = await service.listRooms({});
      expect(result.items[0]).toEqual(
        expect.objectContaining({ readingStatus: 'READ', readingsReady: true }),
      );
    });

    it('导入租约仅有起算读数时保持待抄表', async () => {
      const today = dayjs.utc().startOf('day');
      const baselineDate = today.subtract(30, 'day');
      leaseQueryService.findActivePaginated.mockResolvedValue(
        paged([makeImportedLease('l1', '101')]),
      );
      mockReadingsWithBaselines(
        [
          reading('l1', MeterType.WATER, baselineDate.format('YYYY-MM-DD'), 10),
          reading('l1', MeterType.POWER, baselineDate.format('YYYY-MM-DD'), 20),
        ],
        baselineDate.toDate(),
      );
      mockReadingCounts([{ leaseId: 'l1', count: '2' }]);
      mockUtilityBillEnds([]);
      billingEngine.getNextBillingDate.mockReturnValue(today.toDate());

      const result = await service.listRooms({});
      expect(result.items[0]).toEqual(
        expect.objectContaining({
          readingStatus: 'PENDING',
          readingsReady: false,
        }),
      );
    });

    it('导入租约以已出的接续账单终点为结算基准，而非起算读数', async () => {
      const today = dayjs.utc().startOf('day');
      const baselineDate = today.subtract(30, 'day');
      // 最新读数晚于起算读数、但早于上次接续账单终点：已被消费，应判待抄表
      const consumedDate = today.subtract(10, 'day');
      const billedEnd = today.subtract(5, 'day');
      leaseQueryService.findActivePaginated.mockResolvedValue(
        paged([makeImportedLease('l1', '101')]),
      );
      mockReadingsWithBaselines(
        [
          reading('l1', MeterType.WATER, consumedDate.format('YYYY-MM-DD'), 11),
          reading('l1', MeterType.POWER, consumedDate.format('YYYY-MM-DD'), 21),
        ],
        baselineDate.toDate(),
      );
      mockReadingCounts([{ leaseId: 'l1', count: '2' }]);
      mockUtilityBillEnds([
        { leaseId: 'l1', name: '水费', periodEnd: billedEnd.toDate() },
        { leaseId: 'l1', name: '电费', periodEnd: billedEnd.toDate() },
      ]);
      billingEngine.getNextBillingDate.mockReturnValue(today.toDate());

      const result = await service.listRooms({});
      expect(result.items[0]).toEqual(
        expect.objectContaining({
          readingStatus: 'PENDING',
          readingsReady: false,
        }),
      );
    });

    it('导入租约非按表计费的表不参与抄表判定', async () => {
      const today = dayjs.utc().startOf('day');
      const baselineDate = today.subtract(30, 'day');
      leaseQueryService.findActivePaginated.mockResolvedValue(
        paged([
          {
            ...makeImportedLease('l1', '101'),
            importHandover: {
              ...makeImportedLease('l1', '101').importHandover,
              powerBillingMode: 'INCLUDED',
              powerReadingId: null,
            },
          },
        ]),
      );
      // 只有水表有今天的读数，电表已改为含租计费 → 视为已抄齐
      meterReadingsRepo.find
        .mockResolvedValueOnce([
          reading('l1', MeterType.WATER, today.format('YYYY-MM-DD'), 12),
        ])
        .mockResolvedValueOnce([
          { id: 'l1-wr', readingDate: baselineDate.toDate() },
        ]);
      mockReadingCounts([{ leaseId: 'l1', count: '1' }]);
      mockUtilityBillEnds([]);
      billingEngine.getNextBillingDate.mockReturnValue(today.toDate());

      const result = await service.listRooms({});
      expect(result.items[0]).toEqual(
        expect.objectContaining({ readingStatus: 'READ', readingsReady: true }),
      );
    });

    it('无活跃租约时返回空列表', async () => {
      leaseQueryService.findActivePaginated.mockResolvedValue({
        items: [],
        total: 0,
      });
      await expect(service.listRooms({})).resolves.toEqual({
        items: [],
        total: 0,
      });
      expect(meterReadingsRepo.find).not.toHaveBeenCalled();
    });
  });
});
