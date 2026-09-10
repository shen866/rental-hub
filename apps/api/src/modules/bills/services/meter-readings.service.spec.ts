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
});

describe('MeterReadingsService', () => {
  let service: MeterReadingsService;
  let meterReadingsRepo: RepoMock;
  let roomsRepo: RepoMock;
  let billsRepo: RepoMock;
  let billingEngine: {
    retryBillBilling: jest.Mock;
    getNextBillingDate: jest.Mock;
    hasCompleteReadingsForBillingDate: jest.Mock;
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
    roomsRepo = createRepoMock();
    billsRepo = createRepoMock();
    billingEngine = {
      retryBillBilling: jest.fn(),
      getNextBillingDate: jest.fn().mockReturnValue(null),
      hasCompleteReadingsForBillingDate: jest.fn().mockResolvedValue(false),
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
      [Meter, createRepoMock()],
      [Room, roomsRepo],
      [Bill, billsRepo],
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

    it('返回有待抄表房间及各房间最新水电读数', async () => {
      leaseQueryService.findActivePaginated.mockResolvedValue(
        paged([
          {
            id: 'l1',
            roomId: 'r1',
            tenantId: 't1',
            status: LeaseStatus.ACTIVE,
            room: {
              id: 'r1',
              roomNo: '101',
              apartmentId: 'a1',
              apartment: { name: '公寓A' },
            },
          },
          {
            id: 'l2',
            roomId: 'r2',
            tenantId: 't2',
            status: LeaseStatus.ACTIVE,
            room: {
              id: 'r2',
              roomNo: '102',
              apartmentId: 'a1',
              apartment: { name: '公寓A' },
            },
          },
        ]),
      );
      meterReadingsRepo.find.mockResolvedValue([
        {
          meter: { roomId: 'r1', type: MeterType.WATER },
          readingDate: new Date('2025-02-01T00:00:00Z'),
          value: 130,
        },
        {
          meter: { roomId: 'r1', type: MeterType.WATER },
          readingDate: new Date('2025-01-01T00:00:00Z'),
          value: 100,
        },
        {
          meter: { roomId: 'r1', type: MeterType.POWER },
          readingDate: new Date('2025-02-01T00:00:00Z'),
          value: 260,
        },
      ]);
      const result = await service.listRooms({});
      expect(leaseQueryService.findActivePaginated).toHaveBeenCalledWith({});
      expect(result.items).toHaveLength(2);
      expect(result.total).toBe(2);
      expect(result.items[0]).toEqual(
        expect.objectContaining({
          leaseId: 'l1',
          roomId: 'r1',
          roomNo: '101',
          apartmentName: '公寓A',
          lastWaterValue: 130,
          lastPowerValue: 260,
        }),
      );
      // 无读数的房间返回 null
      expect(result.items[1]).toEqual(
        expect.objectContaining({
          roomId: 'r2',
          lastWaterReadingDate: null,
          lastWaterValue: null,
          lastPowerReadingDate: null,
          lastPowerValue: null,
        }),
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

    it('预告窗口内的房间标记 upcoming 并查询读数齐全性，其余房间不查询', async () => {
      leaseQueryService.findActivePaginated.mockResolvedValue(
        paged([
          {
            id: 'l1',
            roomId: 'r1',
            tenantId: 't1',
            status: LeaseStatus.ACTIVE,
            room: {
              id: 'r1',
              roomNo: '101',
              apartmentId: 'a1',
              apartment: { name: '公寓A' },
            },
          },
          {
            id: 'l2',
            roomId: 'r2',
            tenantId: 't2',
            status: LeaseStatus.ACTIVE,
            room: {
              id: 'r2',
              roomNo: '102',
              apartmentId: 'a1',
              apartment: { name: '公寓A' },
            },
          },
        ]),
      );
      meterReadingsRepo.find.mockResolvedValue([]);
      const soon = dayjs.utc().add(2, 'day').startOf('day').toDate();
      billingEngine.getNextBillingDate.mockImplementation(
        (lease: { id: string }) => (lease.id === 'l1' ? soon : null),
      );
      billingEngine.hasCompleteReadingsForBillingDate.mockResolvedValue(true);

      const result = await service.listRooms({});
      expect(result.items[0]).toEqual(
        expect.objectContaining({
          nextBillingDate: soon,
          upcoming: true,
          readingsReady: true,
        }),
      );
      expect(
        billingEngine.hasCompleteReadingsForBillingDate,
      ).toHaveBeenCalledTimes(1);
      expect(result.items[1]).toEqual(
        expect.objectContaining({
          nextBillingDate: null,
          upcoming: false,
          readingsReady: false,
        }),
      );
    });
  });
});
