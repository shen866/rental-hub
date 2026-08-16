import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { MeterType } from '../../apartments/entities/meter.entity';
import { MetersService } from '../../apartments/meters.service';
import { Room } from '../../apartments/entities/room.entity';
import { LeaseStatus } from '../../leases/entities/lease.entity';
import { LeaseQueryService } from '../../leases/services/lease-query.service';
import { BillingEngineService } from './billing-engine.service';
import { Bill, BillStatus } from '../entities/bill.entity';
import { MeterReading } from '../entities/meter-reading.entity';
import { MeterReadingsService } from './meter-readings.service';

type RepoMock = {
  find: jest.Mock;
  findOne: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
  update: jest.Mock;
  delete: jest.Mock;
};

const createRepoMock = (): RepoMock => ({
  find: jest.fn(),
  findOne: jest.fn(),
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
  let billingEngine: { retryBillBilling: jest.Mock };
  let leaseQueryService: { findByRoomOnDate: jest.Mock; findActive: jest.Mock };
  let metersService: { findOrCreateRoomMeter: jest.Mock };

  const room = {
    id: 'r1',
    apartmentId: 'a1',
    roomNo: '101',
    apartment: { id: 'a1', organizationId: 'org1', name: '公寓A' },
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
    billingEngine = { retryBillBilling: jest.fn() };
    leaseQueryService = { findByRoomOnDate: jest.fn(), findActive: jest.fn() };
    metersService = {
      findOrCreateRoomMeter: jest.fn((_orgId, _roomId, type: MeterType) =>
        Promise.resolve({
          id: type === MeterType.WATER ? 'mw1' : 'mp1',
          multiplier: 1,
        }),
      ),
    };

    const repoMap = new Map<unknown, RepoMock>([
      [MeterReading, meterReadingsRepo],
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
    it('房间不存在或不属于该组织时抛出 404', async () => {
      roomsRepo.findOne.mockResolvedValue(null);
      await expect(service.record('org1', input)).rejects.toThrow(
        NotFoundException,
      );
      roomsRepo.findOne.mockResolvedValue({
        ...room,
        apartment: { ...room.apartment, organizationId: 'org2' },
      });
      await expect(service.record('org1', input)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('同房间同日期录入水电两条读数，并关联当日生效租约', async () => {
      roomsRepo.findOne.mockResolvedValue(room);
      leaseQueryService.findByRoomOnDate.mockResolvedValue({
        id: 'l1',
        roomId: 'r1',
      });
      billsRepo.find.mockResolvedValue([]);
      await service.record('org1', input);
      expect(meterReadingsRepo.save).toHaveBeenCalledTimes(2);
      expect(meterReadingsRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: 'org1',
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
      const result = await service.record('org1', input);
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
      const result = await service.record('org1', input);
      expect(billingEngine.retryBillBilling).toHaveBeenCalledTimes(2);
      expect(billingEngine.retryBillBilling).toHaveBeenCalledWith('org1', 'b1');
      expect(result.pendingBillCount).toBe(2);
      expect(result.completedBillIds).toEqual(['b1']);
    });
  });

  describe('list', () => {
    it('按条件查询抄表记录', async () => {
      meterReadingsRepo.find.mockResolvedValue([{ id: 'm1' }]);
      const result = await service.list('org1', {
        roomId: 'r1',
        meterType: MeterType.WATER,
        startDate: '2025-01-01',
        endDate: '2025-02-01',
      });
      const call = meterReadingsRepo.find.mock.calls[0][0];
      expect(call.where.organizationId).toBe('org1');
      expect(call.where.meter.roomId).toBe('r1');
      expect(call.where.meter.type).toBe(MeterType.WATER);
      expect(call.where.readingDate).toBeDefined();
      expect(call.order).toEqual({ readingDate: 'DESC' });
      expect(result).toHaveLength(1);
    });

    it('按公寓过滤（经房间关联）', async () => {
      meterReadingsRepo.find.mockResolvedValue([]);
      await service.list('org1', { apartmentId: 'a1' });
      expect(meterReadingsRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            meter: { room: { apartmentId: 'a1' } },
          }),
        }),
      );
    });
  });

  describe('listRooms', () => {
    it('返回有待抄表房间及各房间最新水电读数', async () => {
      leaseQueryService.findActive.mockResolvedValue([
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
      ]);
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
      const result = await service.listRooms('org1');
      expect(leaseQueryService.findActive).toHaveBeenCalledWith('org1', {
        room: { apartment: true },
      });
      expect(result).toHaveLength(2);
      expect(result[0]).toEqual(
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
      expect(result[1]).toEqual(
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
      leaseQueryService.findActive.mockResolvedValue([]);
      await expect(service.listRooms('org1')).resolves.toEqual([]);
      expect(meterReadingsRepo.find).not.toHaveBeenCalled();
    });
  });
});
