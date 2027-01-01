import { businessDateStart } from '../../../common/utils/date.util';
import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { DataSource, Between, MoreThanOrEqual, LessThanOrEqual } from 'typeorm';
import {
  Meter,
  MeterScope,
  MeterType,
} from '../../apartments/entities/meter.entity';
import { MetersService } from '../../apartments';
import { Room } from '../../apartments/entities/room.entity';
import { LeaseStatus } from '../../leases/entities/lease.entity';
import { LeaseQueryService } from '../../leases';
import { BillingEngineService } from './billing-engine.service';
import { Bill } from '../entities/bill.entity';
import { MeterReading } from '../../apartments/entities/meter-reading.entity';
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
  const taskReadings = jest.fn();
  let meterReadingsRepo: RepoMock;
  let meterRepo: RepoMock;
  let roomsRepo: RepoMock;
  let billsRepo: RepoMock;
  let billingEngine: {
    retryBillBilling: jest.Mock;
    recalculateReadingCharges: jest.Mock;
    getPendingBillingDate: jest.Mock;
    getRequiredReadingMonths: jest.Mock;
    calculateBillingPeriods: jest.Mock;
    billUpTo: jest.Mock;
  };
  let leaseQueryService: {
    findByRoomOnDate: jest.Mock;
    findActive: jest.Mock;
    findReadingOwners: jest.Mock;
    findById: jest.Mock;
  };
  let metersService: {
    findRoomMeter: jest.Mock;
    findOrCreateRoomMeter: jest.Mock;
  };

  const room = {
    id: 'r1',
    apartmentId: 'a1',
    roomNo: '101',
    apartment: { id: 'a1', name: '公寓A' },
  };
  const input = {
    roomId: 'r1',
    leaseId: 'l1',
    month: '2025-02',
    waterValue: 130,
    powerValue: 260,
    note: '二月抄表',
  };

  beforeEach(async () => {
    meterReadingsRepo = createRepoMock();
    meterRepo = createRepoMock();
    roomsRepo = createRepoMock();
    billsRepo = createRepoMock();
    billsRepo.find.mockResolvedValue([]);
    billingEngine = {
      retryBillBilling: jest.fn(),
      recalculateReadingCharges: jest.fn().mockResolvedValue([]),
      getPendingBillingDate: jest.fn().mockReturnValue(null),
      getRequiredReadingMonths: jest.fn().mockReturnValue([]),
      calculateBillingPeriods: jest.fn(),
      billUpTo: jest.fn().mockResolvedValue({ billIds: [] }),
    };
    leaseQueryService = {
      findByRoomOnDate: jest.fn(),
      findActive: jest.fn(),
      findReadingOwners: jest.fn(),
      findById: jest.fn().mockResolvedValue({
        id: 'l1',
        roomId: 'r1',
        startDate: new Date('2025-01-01T00:00:00Z'),
        endDate: new Date('2025-12-31T00:00:00Z'),
      }),
    };
    metersService = {
      findRoomMeter: jest.fn(),
      findOrCreateRoomMeter: jest.fn((_roomId, type: MeterType) =>
        Promise.resolve({
          id: type === MeterType.WATER ? 'mw1' : 'mp1',
          multiplier: 1,
          initialValue: 0,
        }),
      ),
    };

    const repoMap = new Map<unknown, RepoMock>([
      [MeterReading, meterReadingsRepo],
      [Meter, meterRepo],
      [Room, roomsRepo],
      [Bill, billsRepo],
    ]);
    const dataSource = {
      query: taskReadings,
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

    it('录入水电两条按月归属读数，并关联显式目标租约', async () => {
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
          month: new Date('2025-02-01T00:00:00Z'),
        }),
      );
      expect(meterReadingsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          meterId: 'mp1',
          value: 260,
        }),
      );
    });

    it('当月无生效租约时读数 leaseId 为空', async () => {
      roomsRepo.findOne.mockResolvedValue(room);
      leaseQueryService.findByRoomOnDate.mockResolvedValue(null);
      billsRepo.find.mockResolvedValue([]);
      const result = await service.record({
        ...input,
        leaseId: undefined,
        month: dayjs.utc(businessDateStart()).format('YYYY-MM'),
      });
      expect(meterReadingsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ leaseId: null }),
      );
      expect(result.lease).toBeNull();
    });

    it('历史月份未指定目标租约时拒绝录入', async () => {
      roomsRepo.findOne.mockResolvedValue(room);
      await expect(
        service.record({ ...input, leaseId: undefined }),
      ).rejects.toThrow('历史月份补抄必须指定目标租约');
      expect(leaseQueryService.findByRoomOnDate).not.toHaveBeenCalled();
      expect(meterReadingsRepo.save).not.toHaveBeenCalled();
    });

    it('上海月初凌晨退租覆盖当月，零点交接的原合同仅覆盖上月', async () => {
      roomsRepo.findOne.mockResolvedValue(room);
      const lease = {
        id: 'l1',
        roomId: 'r1',
        startDate: new Date('2025-01-01T00:00:00Z'),
        endDate: new Date('2025-12-31T00:00:00Z'),
        occupiesRoom: false,
      };
      leaseQueryService.findById.mockResolvedValueOnce({
        ...lease,
        terminatedAt: new Date('2025-02-01T00:00:00+08:00'),
      });
      await expect(service.record(input)).rejects.toThrow(
        '读数月份不在目标租约合同区间内',
      );
      expect(meterReadingsRepo.save).not.toHaveBeenCalled();
      leaseQueryService.findById.mockResolvedValueOnce({
        ...lease,
        terminatedAt: new Date('2025-02-01T00:15:00+08:00'),
      });
      await service.record(input);
      expect(meterReadingsRepo.save).toHaveBeenCalledTimes(2);
    });

    it('目标租约不属于房间或不覆盖读数月份时拒绝录入', async () => {
      roomsRepo.findOne.mockResolvedValue(room);
      leaseQueryService.findById.mockResolvedValueOnce({
        id: 'l1',
        roomId: 'other',
      });
      await expect(service.record(input)).rejects.toThrow(
        '目标租约不属于该房间',
      );
      leaseQueryService.findById.mockResolvedValueOnce({
        id: 'l1',
        roomId: 'r1',
        startDate: new Date('2025-03-01T00:00:00Z'),
        endDate: new Date('2025-12-31T00:00:00Z'),
      });
      await expect(service.record(input)).rejects.toThrow(
        '读数月份不在目标租约合同区间内',
      );
    });

    it('录入后自动重试该房间的待抄表账单', async () => {
      roomsRepo.findOne.mockResolvedValue(room);
      leaseQueryService.findByRoomOnDate.mockResolvedValue({ id: 'l1' });
      billsRepo.find.mockResolvedValue([{ id: 'b1' }, { id: 'b2' }]);
      billingEngine.retryBillBilling
        .mockResolvedValueOnce({ id: 'b1', confirmation: 'CONFIRMED' })
        .mockResolvedValueOnce({ id: 'b2', confirmation: 'INVALID_READING' });
      const result = await service.record(input);
      expect(billingEngine.retryBillBilling).toHaveBeenCalledTimes(2);
      expect(billingEngine.retryBillBilling).toHaveBeenCalledWith(
        'b1',
        expect.anything(),
        undefined,
        expect.any(String),
      );
      expect(result.pendingBillCount).toBe(2);
      expect(result.completedBillIds).toEqual(['b1']);
      // 抄表后立即推进出账：读数补齐后，此前因缺读数未出的账单自动生成
      expect(billingEngine.billUpTo).toHaveBeenCalledWith('l1');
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

  describe('recordFinalReading', () => {
    const lease = {
      id: 'l1',
      roomId: 'r1',
      waterUnitPrice: 4,
      powerUnitPrice: 1,
    };
    const manager = {
      getRepository: (entity: unknown) => {
        if (entity === MeterReading) return meterReadingsRepo;
        if (entity === Meter) return meterRepo;
        throw new Error('unexpected repository');
      },
    } as never;

    it('试算从已出账读数起算，跨换表时保留最新表盘值和衔接量', async () => {
      const beforeReset = {
        month: new Date('2025-01-01T00:00:00Z'),
        value: 100,
        usageOffset: 0,
      };
      const afterReset = {
        month: new Date('2025-02-01T00:00:00Z'),
        value: 5,
        usageOffset: 110,
      };
      metersService.findRoomMeter.mockResolvedValue({
        id: 'mw1',
        initialValue: 0,
      });
      meterReadingsRepo.findOne
        .mockResolvedValueOnce(afterReset)
        .mockResolvedValueOnce(beforeReset)
        .mockResolvedValueOnce(afterReset);
      const context = await service.finalMeterContext(
        lease as never,
        MeterType.WATER,
        beforeReset.month,
        new Date('2025-03-15T00:00:00Z'),
        manager,
      );
      expect(context).toEqual({
        previousValue: 5,
        previousMonth: '2025-02',
        billingStartValue: -10,
        unitPrice: 4,
      });
      expect(meterReadingsRepo.save).not.toHaveBeenCalled();
    });

    it('终读月晚于最后出账月：终读入账并计算尾期用量', async () => {
      meterRepo.findOneOrFail.mockResolvedValue({ initialValue: 0 });
      meterReadingsRepo.findOne.mockResolvedValue(null);
      meterReadingsRepo.save.mockResolvedValue({
        id: 'mr-final',
        month: new Date('2025-02-01T00:00:00Z'),
        value: 100,
      });

      const amount = await service.recordFinalReading({
        lease: lease as never,
        type: MeterType.WATER,
        tailStart: new Date('2025-01-01T00:00:00Z'),
        finalValue: 100,
        terminateDate: new Date('2025-02-15T00:00:00Z'),
        manager,
      });

      expect(meterReadingsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          meterId: 'mw1',
          leaseId: 'l1',
          value: 100,
          month: new Date('2025-02-01T00:00:00Z'),
        }),
      );
      expect(amount).toBe(400);
    });

    it('同月已有读数：以已有读数为止轧差终读，不重复写入', async () => {
      meterRepo.findOneOrFail.mockResolvedValue({ initialValue: 0 });
      meterReadingsRepo.findOne.mockResolvedValue({
        id: 'mr-jan',
        month: new Date('2025-01-01T00:00:00Z'),
        value: 80,
        usageOffset: 0,
      });

      const amount = await service.recordFinalReading({
        lease: lease as never,
        type: MeterType.WATER,
        tailStart: new Date('2025-01-01T00:00:00Z'),
        finalValue: 100,
        terminateDate: new Date('2025-01-15T00:00:00Z'),
        manager,
      });

      expect(meterReadingsRepo.save).not.toHaveBeenCalled();
      expect(amount).toBe(80);
    });

    it('同月尚无读数：终读入账，尾期从上一月读数起算', async () => {
      meterRepo.findOneOrFail.mockResolvedValue({ initialValue: 0 });
      meterReadingsRepo.findOne
        .mockResolvedValueOnce(null) // 当月已有读数
        .mockResolvedValueOnce(null) // saveMeterReading 的 previous
        .mockResolvedValueOnce(null) // saveMeterReading 的 next
        .mockResolvedValueOnce(null) // findTenancyReadingAtMonth 最后出账月
        .mockResolvedValueOnce({ value: 50 }); // findTenancyReadingBeforeMonth
      meterReadingsRepo.save.mockResolvedValue({
        id: 'mr-final',
        month: new Date('2025-01-01T00:00:00Z'),
        value: 100,
      });

      const amount = await service.recordFinalReading({
        lease: lease as never,
        type: MeterType.WATER,
        tailStart: new Date('2025-01-01T00:00:00Z'),
        finalValue: 100,
        terminateDate: new Date('2025-01-15T00:00:00Z'),
        manager,
      });

      expect(meterReadingsRepo.save).toHaveBeenCalled();
      expect(amount).toBe(200);
    });
  });

  describe('correct', () => {
    const reading = (overrides: Record<string, unknown> = {}) => ({
      id: 'mr1',
      meterId: 'mw1',
      meter: { id: 'mw1', roomId: 'r1', type: MeterType.WATER },
      leaseId: 'l1',
      masterLeaseId: null,
      month: new Date('2025-02-01T00:00:00Z'),
      value: 130,
      usageOffset: 0,
      transition: null,
      ...overrides,
    });

    it('未提供任何修改项时抛出 400', async () => {
      await expect(
        service.correct('mr1', { reason: '录错' }, 'u1'),
      ).rejects.toThrow('请至少修改读数或月份');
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

    it('同归属目标月份已有读数时拒绝更正', async () => {
      meterReadingsRepo.findOne
        .mockResolvedValueOnce(reading())
        .mockResolvedValueOnce(reading())
        .mockResolvedValueOnce({ id: 'dup', value: 1 });
      await expect(
        service.correct('mr1', { month: '2025-03', reason: '录错' }, 'u1'),
      ).rejects.toThrow('该归属在目标月份已有读数');
    });

    it('其他归属的同月读数不阻塞更正', async () => {
      meterReadingsRepo.findOne
        .mockResolvedValueOnce(reading())
        .mockResolvedValueOnce(reading())
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null);
      meterReadingsRepo.findOneOrFail.mockResolvedValue(reading());
      await service.correct('mr1', { value: 135, reason: '录错' }, 'u1');
      expect(meterReadingsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ value: 135, leaseId: 'l1' }),
      );
    });

    it('更正后读数小于上一期时拒绝更正', async () => {
      meterReadingsRepo.findOne
        .mockResolvedValueOnce(reading())
        .mockResolvedValueOnce(reading())
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce({ id: 'p1', value: 400, usageOffset: 0 })
        .mockResolvedValueOnce(null);
      await expect(
        service.correct('mr1', { value: 300, reason: '录错' }, 'u1'),
      ).rejects.toThrow('不能小于上一期累计读数 400');
    });

    it('更正读数/月份并留痕，同时重算该房间受影响账单', async () => {
      const target = reading();
      meterReadingsRepo.findOne
        .mockResolvedValueOnce(target)
        .mockResolvedValueOnce(target)
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null);
      meterReadingsRepo.findOneOrFail.mockResolvedValue(target);
      billingEngine.recalculateReadingCharges.mockResolvedValue(['b1', 'b2']);

      const result = await service.correct(
        'mr1',
        { value: 125, month: '2025-03', reason: '末位多录一个 0' },
        'u1',
      );

      expect(meterReadingsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          value: 125,
          month: new Date('2025-03-01T00:00:00Z'),
          leaseId: 'l1',
          correctedById: 'u1',
          correctionNote: '末位多录一个 0',
          previousValue: 130,
          previousMonth: new Date('2025-02-01T00:00:00Z'),
        }),
      );
      expect(billingEngine.recalculateReadingCharges).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'mr1' }),
        MeterType.WATER,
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
    const december = new Date('2024-12-01');
    const january = new Date('2025-01-01');
    it.each([
      [{ startMonth: '2024-12' }, MoreThanOrEqual(december)],
      [{ endMonth: '2025-01' }, LessThanOrEqual(january)],
      [
        { startMonth: '2025-01', endMonth: '2025-01' },
        Between(january, january),
      ],
      [
        { startMonth: '2024-12', endMonth: '2025-01' },
        Between(december, january),
      ],
    ] as const)('按包含边界的月份条件查询 %j', async (filters, expected) => {
      meterReadingsRepo.findAndCount.mockResolvedValue([[], 0]);
      await service.list(filters);
      expect(
        meterReadingsRepo.findAndCount.mock.calls[0][0].where.month,
      ).toEqual(expected);
    });
    /** 完整读数夹具：含 meter → room → apartment 归属链 */
    const reading = {
      id: 'm1',
      month: new Date('2025-02-01T00:00:00Z'),
      value: 130,
      usageOffset: 0,
      transition: null,
      note: null,
      leaseId: 'l1',
      masterLeaseId: null,
      correctedAt: null,
      correctionNote: null,
      createdAt: new Date('2025-02-10T00:00:00Z'),
      updatedAt: new Date('2025-02-10T00:00:00Z'),
      meter: {
        id: 'mw1',
        type: MeterType.WATER,
        scope: MeterScope.ROOM,
        code: 'RM-WATER-1',
        room: {
          id: 'r1',
          roomNo: '101',
          apartment: { id: 'a1', name: '公寓A' },
        },
      },
    };

    it('按条件查询抄表记录并扁平化公寓/房间/月份归属', async () => {
      meterReadingsRepo.findAndCount.mockResolvedValue([[reading], 1]);
      const result = await service.list({
        roomId: 'r1',
        meterType: MeterType.WATER,
        startMonth: '2025-01',
        endMonth: '2025-02',
      });
      const call = meterReadingsRepo.findAndCount.mock.calls[0][0];
      expect(call.where.meter.roomId).toBe('r1');
      expect(call.where.meter.type).toBe(MeterType.WATER);
      expect(call.where.month).toEqual(
        Between(new Date('2025-01-01'), new Date('2025-02-01')),
      );
      expect(call.order).toEqual({
        month: 'DESC',
        createdAt: 'DESC',
        id: 'DESC',
      });
      expect(result.items).toHaveLength(1);
      expect(result.items[0]).toEqual(
        expect.objectContaining({
          id: 'm1',
          apartmentName: '公寓A',
          roomNo: '101',
          meterType: MeterType.WATER,
          meterScope: MeterScope.ROOM,
        }),
      );
      expect(result.total).toBe(1);
    });

    it('按公寓同时过滤房间分表与公寓总表', async () => {
      meterReadingsRepo.findAndCount.mockResolvedValue([[], 0]);
      await service.list({ apartmentId: 'a1', meterType: MeterType.WATER });
      expect(meterReadingsRepo.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({
          where: [
            expect.objectContaining({
              meter: {
                type: MeterType.WATER,
                room: { apartmentId: 'a1' },
              },
            }),
            expect.objectContaining({
              meter: { type: MeterType.WATER, apartmentId: 'a1' },
            }),
          ],
        }),
      );
    });

    it('按表计范围过滤', async () => {
      meterReadingsRepo.findAndCount.mockResolvedValue([[], 0]);
      await service.list({ meterScope: MeterScope.APARTMENT });
      expect(meterReadingsRepo.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            meter: { scope: MeterScope.APARTMENT },
          }),
        }),
      );
    });
  });

  describe('listTasks', () => {
    const makeLease = (id: string, roomNo: string) => ({
      id,
      roomId: `room-${id}`,
      tenantId: 't1',
      status: LeaseStatus.ACTIVE,
      startDate: '2025-01-01',
      rentCycle: 'MONTHLY',
      room: {
        id: `room-${id}`,
        roomNo,
        apartmentId: 'a1',
        apartment: { name: '公寓A' },
      },
    });

    /** 水电读数构造：月份归属，同一房间同表计按月份倒序即为列表语义下的最新读数 */
    const reading = (
      leaseId: string,
      type: MeterType,
      month: string,
      value: number,
    ) => ({
      type,
      leaseId,
      month,
      value,
    });

    const startOfThisMonth = dayjs.utc(businessDateStart()).startOf('month');
    const monthAt = (offset: number) =>
      startOfThisMonth.add(offset, 'month').format('YYYY-MM');
    /** 应抄月份：月首即该月出账日，偏移为负即已逾期 */
    const requiredAt = (offset: number) => ({
      month: startOfThisMonth.add(offset, 'month').toDate(),
      billingDate: startOfThisMonth.add(offset, 'month').toDate(),
    });
    /** 按租约 id 指定应抄月份序列 */
    const mockRequired = (
      byLease: Record<string, ReturnType<typeof requiredAt>[]>,
    ) => {
      billingEngine.getRequiredReadingMonths.mockImplementation(
        (lease: { id: string }) => byLease[lease.id] ?? [],
      );
    };

    it('相同条款复用日历，合同周期变更和不同锚点独立计算', async () => {
      leaseQueryService.findActive.mockResolvedValue([
        makeLease('a', '1'),
        makeLease('b', '2'),
        { ...makeLease('c', '3'), rentChanges: [{ rentCycle: 'QUARTERLY' }] },
        { ...makeLease('d', '4'), billingAnchorDate: '2025-01-02' },
      ]);
      taskReadings.mockResolvedValue([]);
      mockRequired({ a: [requiredAt(0)], c: [requiredAt(-1)] });
      const result = await service.listTasks({});
      expect(billingEngine.getRequiredReadingMonths).toHaveBeenCalledTimes(3);
      expect(result.items.map((row) => row.leaseId).sort()).toEqual([
        'a',
        'b',
        'c',
      ]);
    });

    it('多份续租首期一次取回上期租约，原租约已有读数时不重复催抄', async () => {
      leaseQueryService.findActive.mockResolvedValue([]);
      const previous = monthAt(-1);
      const current = monthAt(0);
      billsRepo.find.mockResolvedValue(
        ['a', 'b'].map((id) => ({
          leaseId: id,
          billingCycleStart: requiredAt(0).month,
          billingDate: requiredAt(0).billingDate,
          lease: {
            ...makeLease(id, id),
            startDate: current + '-01',
            openingUsageFrom: previous + '-01',
            renewedFromLeaseId: 'old-' + id,
          },
        })),
      );
      leaseQueryService.findReadingOwners.mockResolvedValue([
        makeLease('old-a', 'a'),
        makeLease('old-b', 'b'),
      ]);
      taskReadings.mockResolvedValue([
        reading('old-a', MeterType.WATER, previous, 10),
        reading('old-a', MeterType.POWER, previous, 20),
      ]);
      mockRequired({});
      const result = await service.listTasks({});
      expect(result.items.map((row) => row.leaseId).sort()).toEqual([
        'a',
        'b',
        'old-b',
      ]);
      expect(leaseQueryService.findReadingOwners).toHaveBeenCalledTimes(1);
      expect(leaseQueryService.findReadingOwners).toHaveBeenCalledWith([
        'old-a',
        'old-b',
      ]);
      expect(leaseQueryService.findById).not.toHaveBeenCalled();
    });

    it('每个应抄月份一条任务，已抄月份不再出现', async () => {
      leaseQueryService.findActive.mockResolvedValue([makeLease('l1', '101')]);
      taskReadings.mockResolvedValue([
        reading('l1', MeterType.WATER, monthAt(-1), 130),
        reading('l1', MeterType.POWER, monthAt(-1), 260),
      ]);
      mockRequired({ l1: [requiredAt(-2), requiredAt(-1)] });

      const result = await service.listTasks({});
      expect(leaseQueryService.findActive).toHaveBeenCalledWith(
        { room: { apartment: true } },
        {},
      );
      expect(result.items).toHaveLength(1);
      expect(result.total).toBe(1);
      expect(result.items[0]).toEqual(
        expect.objectContaining({
          taskId: `l1:${monthAt(-2)}`,
          leaseId: 'l1',
          roomNo: '101',
          apartmentName: '公寓A',
          month: monthAt(-2),
        }),
      );
    });

    it('无任何读数时首条为缺初始读数，其后按出账日分逾期/待抄（当天出账不逾期）', async () => {
      leaseQueryService.findActive.mockResolvedValue([makeLease('l1', '101')]);
      taskReadings.mockResolvedValue([]);
      const dueToday = {
        month: startOfThisMonth.toDate(),
        billingDate: businessDateStart(),
      };
      mockRequired({ l1: [requiredAt(-2), requiredAt(-1), dueToday] });

      const result = await service.listTasks({});
      expect(result.items.map((item) => item.readingStatus)).toEqual([
        'MISSING_INITIAL',
        'OVERDUE',
        'PENDING',
      ]);
      expect(result.items.map((item) => item.month)).toEqual([
        monthAt(-2),
        monthAt(-1),
        monthAt(0),
      ]);
    });

    it('任务展示应抄序列上一期的本租约读数作录入参考', async () => {
      leaseQueryService.findActive.mockResolvedValue([makeLease('l1', '101')]);
      taskReadings.mockResolvedValue([
        reading('l1', MeterType.WATER, monthAt(-2), 100),
        reading('l1', MeterType.POWER, monthAt(-2), 200),
      ]);
      mockRequired({ l1: [requiredAt(-2), requiredAt(-1)] });

      // 前一期（-2）已抄，本期（-1）未抄：上一期参照应指向 -2 的读数
      const [task] = (await service.listTasks({})).items;
      expect(task).toEqual(
        expect.objectContaining({
          month: monthAt(-1),
          previousWaterMonth: monthAt(-2),
          previousWaterValue: 100,
          previousPowerMonth: monthAt(-2),
          previousPowerValue: 200,
        }),
      );
    });

    it('连续两期缺抄时，后一期的上一期参照指向未录的前一期而非更早旧读数', async () => {
      leaseQueryService.findActive.mockResolvedValue([makeLease('l1', '101')]);
      // 仅更早的 -3 有读数；-2、-1 两期均缺抄
      taskReadings.mockResolvedValue([
        reading('l1', MeterType.WATER, monthAt(-3), 100),
        reading('l1', MeterType.POWER, monthAt(-3), 200),
      ]);
      mockRequired({
        l1: [requiredAt(-3), requiredAt(-2), requiredAt(-1)],
      });

      const [first, second] = (await service.listTasks({})).items;
      // -3 已抄不产生任务；-2 任务参照 -3（有旧读数）；-1 任务参照 -2（未录 → 值为空）
      expect(first).toEqual(
        expect.objectContaining({
          month: monthAt(-2),
          previousWaterMonth: monthAt(-3),
          previousWaterValue: 100,
        }),
      );
      expect(second).toEqual(
        expect.objectContaining({
          month: monthAt(-1),
          previousWaterMonth: monthAt(-2),
          previousWaterValue: null,
          previousPowerMonth: monthAt(-2),
          previousPowerValue: null,
        }),
      );
    });

    it('默认只列已到期任务，upcomingDays 额外列入未到期任务', async () => {
      leaseQueryService.findActive.mockResolvedValue([makeLease('l1', '101')]);
      taskReadings.mockResolvedValue([]);
      mockRequired({ l1: [requiredAt(-1), requiredAt(1)] });

      const dueOnly = await service.listTasks({});
      expect(dueOnly.items.map((item) => item.month)).toEqual([monthAt(-1)]);

      const withWindow = await service.listTasks({ upcomingDays: 60 });
      expect(withWindow.items.map((item) => item.month)).toEqual([
        monthAt(-1),
        monthAt(1),
      ]);
    });

    it('导入租约非按表计费的表不参与抄表判定', async () => {
      leaseQueryService.findActive.mockResolvedValue([
        {
          ...makeLease('l1', '101'),
          importHandover: {
            waterBillingMode: 'METERED',
            powerBillingMode: 'INCLUDED',
          },
        },
      ]);
      taskReadings.mockResolvedValue([
        reading('l1', MeterType.WATER, monthAt(-1), 12),
      ]);
      mockRequired({ l1: [requiredAt(-1)] });

      await expect(service.listTasks({})).resolves.toEqual({
        items: [],
        total: 0,
      });
    });

    it('水电均非按表计费的租约不产生任务', async () => {
      leaseQueryService.findActive.mockResolvedValue([
        {
          ...makeLease('l1', '101'),
          importHandover: {
            waterBillingMode: 'INCLUDED',
            powerBillingMode: 'FIXED',
          },
        },
      ]);
      taskReadings.mockResolvedValue([]);
      mockRequired({ l1: [requiredAt(-1)] });

      await expect(service.listTasks({})).resolves.toEqual({
        items: [],
        total: 0,
      });
    });

    it.each([
      ['00:00', []],
      ['00:01', ['2025-02']],
    ] as const)(
      '指定已结束合同按上海时间 %s 确定最后可抄月份',
      async (time, months) => {
        leaseQueryService.findById.mockResolvedValue({
          ...makeLease('l1', '101'),
          occupiesRoom: false,
          terminatedAt: new Date('2025-02-01T' + time + ':00+08:00'),
        });
        taskReadings.mockResolvedValue([
          reading('l1', MeterType.WATER, '2025-01', 5),
          reading('l1', MeterType.POWER, '2025-01', 8),
        ]);
        mockRequired({ l1: [] });
        const result = await service.listTasks({ leaseId: 'l1' });
        expect(result.items.map((item) => item.month)).toEqual(months);
      },
    );

    it('leaseId 深链定位单个租约（不受活跃列表分页限制）', async () => {
      leaseQueryService.findById.mockResolvedValue(makeLease('l1', '101'));
      taskReadings.mockResolvedValue([]);
      mockRequired({ l1: [requiredAt(-1)] });

      const result = await service.listTasks({ leaseId: 'l1' });
      expect(leaseQueryService.findById).toHaveBeenCalledWith('l1', {
        room: { apartment: true },
      });
      expect(result.items.map((item) => item.taskId)).toEqual([
        `l1:${monthAt(-1)}`,
      ]);
    });

    it('待抄表账单反查：出账日历外的缺失月份也生成补录任务', async () => {
      leaseQueryService.findActive.mockResolvedValue([]);
      const lease = makeLease('l1', '101');
      billsRepo.find.mockResolvedValue([
        {
          id: 'b1',
          leaseId: 'l1',
          billingCycleStart: startOfThisMonth.toDate(),
          billingDate: startOfThisMonth.toDate(),
          lease,
          items: [],
        },
      ]);
      taskReadings.mockResolvedValue([]);
      mockRequired({});

      const result = await service.listTasks({});
      expect(result.items.map((item) => item.month)).toEqual([
        monthAt(-1),
        monthAt(0),
      ]);
      expect(result.items.every((item) => item.leaseId === 'l1')).toBe(true);
    });

    it('待抄表账单读数齐全但条目读数异常时生成 INVALID 任务', async () => {
      leaseQueryService.findActive.mockResolvedValue([]);
      const lease = makeLease('l1', '101');
      billsRepo.find.mockResolvedValue([
        {
          id: 'b1',
          leaseId: 'l1',
          billingCycleStart: startOfThisMonth.toDate(),
          billingDate: startOfThisMonth.toDate(),
          lease,
          category: 'UTILITY',
          confirmation: 'INVALID_READING',
        },
      ]);
      taskReadings.mockResolvedValue([
        reading('l1', MeterType.WATER, monthAt(-1), 100),
        reading('l1', MeterType.POWER, monthAt(-1), 200),
        reading('l1', MeterType.WATER, monthAt(0), 90),
        reading('l1', MeterType.POWER, monthAt(0), 180),
      ]);
      mockRequired({});

      const result = await service.listTasks({});
      expect(result.items).toHaveLength(1);
      expect(result.items[0]).toEqual(
        expect.objectContaining({
          month: monthAt(0),
          readingStatus: 'INVALID',
        }),
      );
    });

    it('待抄表账单读数齐全且条目正常时不额外生成任务', async () => {
      leaseQueryService.findActive.mockResolvedValue([]);
      const lease = makeLease('l1', '101');
      billsRepo.find.mockResolvedValue([
        {
          id: 'b1',
          leaseId: 'l1',
          billingCycleStart: startOfThisMonth.toDate(),
          billingDate: startOfThisMonth.toDate(),
          lease,
          items: [{ category: 'UTILITY', confirmation: 'CONFIRMED' }],
        },
      ]);
      taskReadings.mockResolvedValue([
        reading('l1', MeterType.WATER, monthAt(-1), 100),
        reading('l1', MeterType.POWER, monthAt(-1), 200),
        reading('l1', MeterType.WATER, monthAt(0), 90),
        reading('l1', MeterType.POWER, monthAt(0), 180),
      ]);
      mockRequired({});

      await expect(service.listTasks({})).resolves.toEqual({
        items: [],
        total: 0,
      });
    });

    it('无活跃租约时返回空列表', async () => {
      leaseQueryService.findActive.mockResolvedValue([]);
      await expect(service.listTasks({})).resolves.toEqual({
        items: [],
        total: 0,
      });
      expect(meterReadingsRepo.find).not.toHaveBeenCalled();
    });
  });
});
