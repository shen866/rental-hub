import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Room, RoomStatus } from '../apartments/entities/room.entity';
import {
  MeterReading,
  MeterType,
} from '../bills/entities/meter-reading.entity';
import { BillingEngineService } from '../bills/billing-engine.service';
import { Tenant } from '../tenants/entities/tenant.entity';
import { CreateLeaseDto } from './dto/create-lease.dto';
import { DepositType } from './entities/deposit.entity';
import { FeeType, LeaseFee } from './entities/lease-fee.entity';
import { Lease, LeaseStatus, RentCycle } from './entities/lease.entity';
import { LeaseLifecycleService } from './lease-lifecycle.service';
import { LeasesService } from './leases.service';

type RepoMock = {
  find: jest.Mock;
  findOne: jest.Mock;
  count: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
  update: jest.Mock;
  softDelete: jest.Mock;
};

const createRepoMock = (): RepoMock => ({
  find: jest.fn(),
  findOne: jest.fn(),
  count: jest.fn(),
  create: jest.fn((data) => data),
  save: jest.fn((data) => Promise.resolve(data)),
  update: jest.fn(),
  softDelete: jest.fn(),
});

describe('LeasesService', () => {
  let service: LeasesService;
  let leasesRepo: RepoMock;
  let roomsRepo: RepoMock;
  let tenantsRepo: RepoMock;
  let txLeaseRepo: RepoMock;
  let txFeeRepo: RepoMock;
  let txRoomRepo: RepoMock;
  let txMeterRepo: RepoMock;
  let dataSource: { transaction: jest.Mock };
  let billingEngine: {
    createDepositBill: jest.Mock;
    generateLeaseBills: jest.Mock;
  };
  let manager: { getRepository: jest.Mock };

  const baseDto: CreateLeaseDto = {
    roomId: 'room1',
    tenantId: 'tenant1',
    startDate: '2025-01-01',
    endDate: '2025-12-31',
    rentCycle: RentCycle.MONTHLY,
    rentAmount: 1000,
    waterUnitPrice: 5,
    powerUnitPrice: 1,
  };

  const vacantRoom = {
    id: 'room1',
    status: RoomStatus.VACANT,
    apartmentId: 'apt1',
  };

  beforeEach(async () => {
    leasesRepo = createRepoMock();
    roomsRepo = createRepoMock();
    tenantsRepo = createRepoMock();
    txLeaseRepo = createRepoMock();
    txFeeRepo = createRepoMock();
    txRoomRepo = createRepoMock();
    txMeterRepo = createRepoMock();
    txLeaseRepo.save.mockImplementation((data) =>
      Promise.resolve({ ...data, id: 'lease1' }),
    );

    const txRepoMap = new Map<unknown, RepoMock>([
      [Lease, txLeaseRepo],
      [LeaseFee, txFeeRepo],
      [Room, txRoomRepo],
      [MeterReading, txMeterRepo],
    ]);
    manager = { getRepository: jest.fn((entity) => txRepoMap.get(entity)) };
    dataSource = {
      transaction: jest.fn((cb: (m: unknown) => unknown) => cb(manager)),
    };
    billingEngine = {
      createDepositBill: jest.fn(),
      generateLeaseBills: jest.fn().mockResolvedValue([]),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LeasesService,
        LeaseLifecycleService,
        { provide: getRepositoryToken(Lease), useValue: leasesRepo },
        { provide: getRepositoryToken(Room), useValue: roomsRepo },
        { provide: getRepositoryToken(Tenant), useValue: tenantsRepo },
        { provide: DataSource, useValue: dataSource },
        { provide: BillingEngineService, useValue: billingEngine },
      ],
    }).compile();
    service = module.get(LeasesService);
  });

  describe('list', () => {
    it('返回组织租约（含 room.apartment、tenant、fees）并附带 hasExpired', async () => {
      leasesRepo.find.mockResolvedValue([
        {
          id: 'l1',
          status: LeaseStatus.ACTIVE,
          endDate: new Date('2000-01-01'),
        },
      ]);
      const result = await service.list('org1');
      expect(leasesRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { organizationId: 'org1' },
          relations: { room: { apartment: true }, tenant: true, fees: true },
        }),
      );
      expect(result[0].hasExpired).toBe(true);
    });

    it('支持 status 与 roomId 过滤', async () => {
      leasesRepo.find.mockResolvedValue([]);
      await service.list('org1', { status: LeaseStatus.ACTIVE, roomId: 'r1' });
      expect(leasesRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            organizationId: 'org1',
            status: LeaseStatus.ACTIVE,
            roomId: 'r1',
          },
        }),
      );
    });
  });

  describe('getById', () => {
    it('租约不存在时抛出 404', async () => {
      leasesRepo.findOne.mockResolvedValue(null);
      await expect(service.getById('org1', 'l9')).rejects.toThrow(
        new NotFoundException('租约不存在'),
      );
    });

    it('返回含 deposits 关联的租约详情', async () => {
      leasesRepo.findOne.mockResolvedValue({
        id: 'l1',
        status: LeaseStatus.ACTIVE,
        endDate: new Date('2099-01-01'),
        deposits: [],
      });
      const result = await service.getById('org1', 'l1');
      expect(leasesRepo.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'l1', organizationId: 'org1' },
          relations: {
            room: { apartment: true },
            tenant: true,
            fees: true,
            deposits: true,
          },
        }),
      );
      expect(result.hasExpired).toBe(false);
    });
  });

  describe('create', () => {
    it('房间不存在或不属于该组织时抛出 404', async () => {
      roomsRepo.findOne.mockResolvedValue(null);
      await expect(service.create('org1', baseDto)).rejects.toThrow(
        new NotFoundException('房间不存在'),
      );
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it.each([RoomStatus.OCCUPIED, RoomStatus.MAINTENANCE, RoomStatus.SELF_USE])(
      '房间状态为 %s 时拒绝签约',
      async (status) => {
        roomsRepo.findOne.mockResolvedValue({ ...vacantRoom, status });
        await expect(service.create('org1', baseDto)).rejects.toThrow(
          BadRequestException,
        );
        expect(dataSource.transaction).not.toHaveBeenCalled();
      },
    );

    it('租客不存在或不属于该组织时抛出 404', async () => {
      roomsRepo.findOne.mockResolvedValue(vacantRoom);
      tenantsRepo.findOne.mockResolvedValue(null);
      await expect(service.create('org1', baseDto)).rejects.toThrow(
        new NotFoundException('租客不存在'),
      );
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('创建 DRAFT 租约：保存租约与费用，不生成押金/账单、不改房间状态', async () => {
      roomsRepo.findOne.mockResolvedValue(vacantRoom);
      tenantsRepo.findOne.mockResolvedValue({ id: 'tenant1' });
      leasesRepo.findOne.mockResolvedValue({
        id: 'lease1',
        status: LeaseStatus.DRAFT,
        endDate: new Date('2025-12-31'),
      });
      const dto: CreateLeaseDto = {
        ...baseDto,
        status: LeaseStatus.DRAFT,
        roomDepositAmount: 2000,
        fees: [{ type: FeeType.MANAGEMENT, name: '管理费', amount: 50 }],
      };
      const result = await service.create('org1', dto);

      expect(txLeaseRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: 'org1',
          roomId: 'room1',
          tenantId: 'tenant1',
          status: LeaseStatus.DRAFT,
          depositAmount: 2000,
        }),
      );
      expect(txFeeRepo.save).toHaveBeenCalledWith([
        expect.objectContaining({
          leaseId: 'lease1',
          type: FeeType.MANAGEMENT,
          amount: 50,
        }),
      ]);
      expect(billingEngine.createDepositBill).not.toHaveBeenCalled();
      expect(billingEngine.generateLeaseBills).not.toHaveBeenCalled();
      expect(txRoomRepo.update).not.toHaveBeenCalled();
      expect(txMeterRepo.save).not.toHaveBeenCalled();
      expect(result.id).toBe('lease1');
    });

    it('创建 ACTIVE 租约：走完整事务流程（押金账单、初始读数、房间置已租、生成当期账单）', async () => {
      roomsRepo.findOne.mockResolvedValue(vacantRoom);
      tenantsRepo.findOne.mockResolvedValue({ id: 'tenant1' });
      leasesRepo.findOne.mockResolvedValue({
        id: 'lease1',
        status: LeaseStatus.ACTIVE,
        endDate: new Date('2025-12-31'),
      });
      const dto: CreateLeaseDto = {
        ...baseDto,
        status: LeaseStatus.ACTIVE,
        roomDepositAmount: 2000,
        keyDepositAmount: 100,
        initialWaterReading: 10,
        initialPowerReading: 20,
        fees: [{ type: FeeType.NETWORK, name: '网络费', amount: 30 }],
      };
      await service.create('org1', dto);

      expect(billingEngine.createDepositBill).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'lease1' }),
        DepositType.ROOM,
        2000,
        manager,
      );
      expect(billingEngine.createDepositBill).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'lease1' }),
        DepositType.KEY,
        100,
        manager,
      );
      // 初始水电读数：readingDate 为起租日 UTC 零点
      expect(txMeterRepo.save).toHaveBeenCalledTimes(2);
      expect(txMeterRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: 'org1',
          roomId: 'room1',
          leaseId: 'lease1',
          meterType: MeterType.WATER,
          value: 10,
          readingDate: new Date('2025-01-01T00:00:00.000Z'),
        }),
      );
      expect(txMeterRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          meterType: MeterType.POWER,
          value: 20,
        }),
      );
      expect(txRoomRepo.update).toHaveBeenCalledWith('room1', {
        status: RoomStatus.OCCUPIED,
      });
      expect(billingEngine.generateLeaseBills).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'lease1',
          fees: [expect.objectContaining({ name: '网络费' })],
        }),
        { onlyCurrentPeriod: true },
        manager,
      );
    });

    it('ACTIVE 租约未提供初始读数/钥匙押金时不写读数、钥匙押金按 0 处理', async () => {
      roomsRepo.findOne.mockResolvedValue(vacantRoom);
      tenantsRepo.findOne.mockResolvedValue({ id: 'tenant1' });
      leasesRepo.findOne.mockResolvedValue({
        id: 'lease1',
        status: LeaseStatus.ACTIVE,
        endDate: new Date('2025-12-31'),
      });
      await service.create('org1', {
        ...baseDto,
        status: LeaseStatus.ACTIVE,
        roomDepositAmount: 2000,
      });
      expect(txMeterRepo.save).not.toHaveBeenCalled();
      expect(billingEngine.createDepositBill).toHaveBeenCalledWith(
        expect.anything(),
        DepositType.KEY,
        0,
        manager,
      );
    });
  });

  describe('update', () => {
    const activeLease = {
      id: 'lease1',
      organizationId: 'org1',
      roomId: 'room1',
      status: LeaseStatus.ACTIVE,
      endDate: new Date('2025-12-31'),
    };

    it('租约不存在时抛出 404', async () => {
      leasesRepo.findOne.mockResolvedValue(null);
      await expect(
        service.update('org1', 'l9', { rentAmount: 1200 }),
      ).rejects.toThrow(NotFoundException);
    });

    it.each([LeaseStatus.DRAFT, LeaseStatus.TERMINATED, LeaseStatus.EXPIRED])(
      '状态为 %s 时拒绝变更',
      async (status) => {
        leasesRepo.findOne.mockResolvedValue({ ...activeLease, status });
        await expect(
          service.update('org1', 'lease1', { rentAmount: 1200 }),
        ).rejects.toThrow(BadRequestException);
        expect(dataSource.transaction).not.toHaveBeenCalled();
      },
    );

    it('ACTIVE 租约更新租金与水电单价', async () => {
      leasesRepo.findOne.mockResolvedValue(activeLease);
      await service.update('org1', 'lease1', {
        rentAmount: 1200,
        waterUnitPrice: 6,
      });
      expect(txLeaseRepo.update).toHaveBeenCalledWith('lease1', {
        rentAmount: 1200,
        waterUnitPrice: 6,
      });
      expect(txFeeRepo.softDelete).not.toHaveBeenCalled();
    });

    it('提供 fees 时整体替换：软删旧费用并写入新费用', async () => {
      leasesRepo.findOne.mockResolvedValue(activeLease);
      await service.update('org1', 'lease1', {
        fees: [{ type: FeeType.SANITATION, name: '卫生费', amount: 10 }],
      });
      expect(txFeeRepo.softDelete).toHaveBeenCalledWith({ leaseId: 'lease1' });
      expect(txFeeRepo.save).toHaveBeenCalledWith([
        expect.objectContaining({
          leaseId: 'lease1',
          type: FeeType.SANITATION,
          amount: 10,
        }),
      ]);
    });
  });

  describe('activate', () => {
    const draftLease = {
      id: 'lease1',
      organizationId: 'org1',
      roomId: 'room1',
      status: LeaseStatus.DRAFT,
      startDate: new Date('2025-01-01'),
      endDate: new Date('2025-12-31'),
      depositAmount: 2000,
      keyDepositAmount: 100,
      fees: [],
    };

    it('租约不存在时抛出 404', async () => {
      leasesRepo.findOne.mockResolvedValue(null);
      await expect(service.activate('org1', 'l9')).rejects.toThrow(
        NotFoundException,
      );
    });

    it.each([LeaseStatus.ACTIVE, LeaseStatus.TERMINATED, LeaseStatus.EXPIRED])(
      '状态为 %s 时拒绝激活',
      async (status) => {
        leasesRepo.findOne.mockResolvedValue({ ...draftLease, status });
        await expect(service.activate('org1', 'lease1')).rejects.toThrow(
          BadRequestException,
        );
        expect(dataSource.transaction).not.toHaveBeenCalled();
      },
    );

    it('房间非空置时拒绝激活', async () => {
      leasesRepo.findOne.mockResolvedValue(draftLease);
      roomsRepo.findOne.mockResolvedValue({
        ...vacantRoom,
        status: RoomStatus.OCCUPIED,
      });
      await expect(service.activate('org1', 'lease1')).rejects.toThrow(
        BadRequestException,
      );
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('激活成功：置 ACTIVE、创建押金账单、无读数按 0 补齐、房间置已租、生成当期账单', async () => {
      leasesRepo.findOne.mockResolvedValue(draftLease);
      roomsRepo.findOne.mockResolvedValue(vacantRoom);
      txMeterRepo.count.mockResolvedValue(0);
      await service.activate('org1', 'lease1');

      expect(txLeaseRepo.update).toHaveBeenCalledWith('lease1', {
        status: LeaseStatus.ACTIVE,
      });
      expect(billingEngine.createDepositBill).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'lease1' }),
        DepositType.ROOM,
        2000,
        manager,
      );
      expect(billingEngine.createDepositBill).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'lease1' }),
        DepositType.KEY,
        100,
        manager,
      );
      expect(txMeterRepo.count).toHaveBeenCalledWith({
        where: { leaseId: 'lease1' },
      });
      expect(txMeterRepo.save).toHaveBeenCalledTimes(2);
      expect(txMeterRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          meterType: MeterType.WATER,
          value: 0,
          readingDate: new Date('2025-01-01T00:00:00.000Z'),
        }),
      );
      expect(txRoomRepo.update).toHaveBeenCalledWith('room1', {
        status: RoomStatus.OCCUPIED,
      });
      expect(billingEngine.generateLeaseBills).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'lease1', status: LeaseStatus.ACTIVE }),
        { onlyCurrentPeriod: true },
        manager,
      );
    });

    it('已有读数时不重复补齐', async () => {
      leasesRepo.findOne.mockResolvedValue(draftLease);
      roomsRepo.findOne.mockResolvedValue(vacantRoom);
      txMeterRepo.count.mockResolvedValue(2);
      await service.activate('org1', 'lease1');
      expect(txMeterRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('terminate', () => {
    const activeLease = {
      id: 'lease1',
      organizationId: 'org1',
      roomId: 'room1',
      status: LeaseStatus.ACTIVE,
      endDate: new Date('2025-12-31'),
    };

    it('租约不存在时抛出 404', async () => {
      leasesRepo.findOne.mockResolvedValue(null);
      await expect(service.terminate('org1', 'l9')).rejects.toThrow(
        NotFoundException,
      );
    });

    it.each([LeaseStatus.DRAFT, LeaseStatus.TERMINATED, LeaseStatus.EXPIRED])(
      '状态为 %s 时拒绝退租',
      async (status) => {
        leasesRepo.findOne.mockResolvedValue({ ...activeLease, status });
        await expect(service.terminate('org1', 'lease1')).rejects.toThrow(
          BadRequestException,
        );
        expect(dataSource.transaction).not.toHaveBeenCalled();
      },
    );

    it('退租成功：置 TERMINATED + terminatedAt，房间置空置', async () => {
      leasesRepo.findOne.mockResolvedValue(activeLease);
      await service.terminate('org1', 'lease1');
      expect(txLeaseRepo.update).toHaveBeenCalledWith('lease1', {
        status: LeaseStatus.TERMINATED,
        terminatedAt: expect.any(Date),
      });
      expect(txRoomRepo.update).toHaveBeenCalledWith('room1', {
        status: RoomStatus.VACANT,
      });
    });
  });
});
