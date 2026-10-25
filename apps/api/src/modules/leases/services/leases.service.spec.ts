import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ApartmentsService } from '../../apartments';
import { Room } from '../../apartments/entities/room.entity';
import { Tenant } from '../../tenants/entities/tenant.entity';
import { FeeType } from '../entities/fee-type.entity';
import { LeaseFee } from '../entities/lease-fee.entity';
import { Lease, LeaseStatus, RentCycle } from '../entities/lease.entity';
import { LeaseLifecycleService } from './lease-lifecycle.service';
import { LeasesService } from './leases.service';
import { OutboxPublisher } from '../../events/outbox-publisher.service';

type RepoMock = {
  find: jest.Mock;
  findBy: jest.Mock;
  findAndCount: jest.Mock;
  findOne: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
  update: jest.Mock;
  softDelete: jest.Mock;
  createQueryBuilder: jest.Mock;
};

const createRepoMock = (): RepoMock => ({
  find: jest.fn(),
  findBy: jest.fn(),
  findAndCount: jest.fn(),
  findOne: jest.fn(),
  create: jest.fn((data) => data),
  save: jest.fn((data) => Promise.resolve(data)),
  update: jest.fn(),
  softDelete: jest.fn(),
  createQueryBuilder: jest.fn(),
});

describe('LeasesService', () => {
  let service: LeasesService;
  let leasesRepo: RepoMock;
  let roomsRepo: RepoMock;
  let tenantsRepo: RepoMock;
  let txLeaseRepo: RepoMock;
  let txFeeRepo: RepoMock;
  let txFeeTypeRepo: RepoMock;
  let txRoomRepo: RepoMock;
  let dataSource: { transaction: jest.Mock; getRepository: jest.Mock };
  let manager: { getRepository: jest.Mock; query: jest.Mock };
  let apartmentsService: { assertApartmentRentable: jest.Mock };

  beforeEach(async () => {
    leasesRepo = createRepoMock();
    roomsRepo = createRepoMock();
    tenantsRepo = createRepoMock();
    txLeaseRepo = createRepoMock();
    txFeeRepo = createRepoMock();
    txFeeTypeRepo = createRepoMock();
    txRoomRepo = createRepoMock();

    const txRepoMap = new Map<unknown, RepoMock>([
      [Lease, txLeaseRepo],
      [LeaseFee, txFeeRepo],
      [FeeType, txFeeTypeRepo],
      [Room, txRoomRepo],
    ]);
    manager = {
      getRepository: jest.fn((entity) => txRepoMap.get(entity)),
      query: jest.fn(),
    };
    dataSource = {
      transaction: jest.fn((cb: (m: unknown) => unknown) => cb(manager)),
      getRepository: jest.fn(),
    };
    apartmentsService = { assertApartmentRentable: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LeasesService,
        LeaseLifecycleService,
        { provide: ApartmentsService, useValue: apartmentsService },
        { provide: getRepositoryToken(Lease), useValue: leasesRepo },
        { provide: getRepositoryToken(Room), useValue: roomsRepo },
        { provide: getRepositoryToken(Tenant), useValue: tenantsRepo },
        { provide: DataSource, useValue: dataSource },
        { provide: OutboxPublisher, useValue: { record: jest.fn() } },
      ],
    }).compile();
    service = module.get(LeasesService);
  });

  describe('list', () => {
    it('返回租约（含 room.apartment、tenant、fees）并附带 hasExpired', async () => {
      leasesRepo.findAndCount.mockResolvedValue([
        [
          {
            id: 'l1',
            status: LeaseStatus.ACTIVE,
            endDate: new Date('2000-01-01'),
          },
        ],
        1,
      ]);
      const result = await service.list();
      expect(leasesRepo.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            importHandover: expect.anything(),
          }),
          relations: { room: { apartment: true }, tenant: true, fees: true },
        }),
      );
      expect(result.items[0].hasExpired).toBe(true);
      expect(result.total).toBe(1);
    });

    it('支持 status 与 roomId 过滤', async () => {
      leasesRepo.findAndCount.mockResolvedValue([[], 0]);
      await service.list({ status: LeaseStatus.ACTIVE, roomId: 'r1' });
      expect(leasesRepo.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            status: LeaseStatus.ACTIVE,
            roomId: 'r1',
          }),
        }),
      );
    });
  });

  describe('getById', () => {
    it('租约不存在时抛出 404', async () => {
      leasesRepo.findOne.mockResolvedValue(null);
      await expect(service.getById('l9')).rejects.toThrow(
        new NotFoundException('租约不存在'),
      );
    });

    it('返回含 deposits / contracts 关联的租约详情', async () => {
      leasesRepo.findOne.mockResolvedValue({
        id: 'l1',
        status: LeaseStatus.ACTIVE,
        endDate: new Date('2099-01-01'),
        deposits: [],
        contracts: [],
      });
      const result = await service.getById('l1');
      expect(leasesRepo.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: 'l1',
            importHandover: expect.anything(),
          }),
          relations: {
            room: { apartment: true },
            tenant: true,
            fees: true,
            deposits: true,
            contracts: true,
          },
        }),
      );
      expect(result.hasExpired).toBe(false);
    });
  });

  describe('assertSignable', () => {
    const dto = {
      roomId: 'r1',
      tenantId: 't1',
      startDate: '2026-01-01',
      endDate: '2027-01-01',
      rentCycle: RentCycle.MONTHLY,
      rentAmount: 1000,
      waterUnitPrice: 5,
      powerUnitPrice: 1,
    };

    it('结束日期必须晚于起租日期', async () => {
      await expect(
        service.assertSignable({ ...dto, endDate: dto.startDate }),
      ).rejects.toThrow('结束日期必须晚于起租日期');
      expect(roomsRepo.findOne).not.toHaveBeenCalled();
    });

    it('分租结束日期不得超过当前拿房合同结束日期', async () => {
      roomsRepo.findOne.mockResolvedValue({
        id: 'r1',
        apartmentId: 'a1',
        status: 'VACANT',
        apartment: { currentMasterLeaseId: 'ml1' },
      });
      const builder = {
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getExists: jest.fn().mockResolvedValue(false),
      };
      leasesRepo.createQueryBuilder.mockReturnValue(builder);
      const masterLeaseRepo = createRepoMock();
      masterLeaseRepo.findOne.mockResolvedValue({
        id: 'ml1',
        startDate: new Date('2025-01-01T00:00:00Z'),
        endDate: new Date('2026-12-31T00:00:00Z'),
      });
      dataSource.getRepository.mockReturnValue(masterLeaseRepo);

      await expect(service.assertSignable(dto)).rejects.toThrow(
        '分租租期不得超过拿房合同期限',
      );
    });
  });

  describe('createLeaseRecord', () => {
    it('保存签约时选择的附加费', async () => {
      txLeaseRepo.find.mockResolvedValue([]);
      txLeaseRepo.save.mockImplementation((data) =>
        Promise.resolve({ ...data, id: 'l1' }),
      );
      txFeeTypeRepo.findBy.mockResolvedValue([{ id: 'ft1', name: '管理费' }]);

      await service.createLeaseRecord(manager as never, {
        roomId: 'r1',
        tenantId: 't1',
        startDate: '2026-01-01',
        endDate: '2027-01-01',
        rentCycle: RentCycle.MONTHLY,
        rentAmount: 1000,
        waterUnitPrice: 5,
        powerUnitPrice: 1,
        fees: [{ feeTypeId: 'ft1', amount: 100 }],
      });

      expect(txFeeRepo.save).toHaveBeenCalledWith([
        expect.objectContaining({
          leaseId: 'l1',
          feeTypeId: 'ft1',
          name: '管理费',
          amount: 100,
        }),
      ]);
    });
  });

  describe('update', () => {
    const activeLease = {
      id: 'lease1',
      roomId: 'room1',
      status: LeaseStatus.ACTIVE,
      endDate: new Date('2025-12-31'),
    };

    it('租约不存在时抛出 404', async () => {
      leasesRepo.findOne.mockResolvedValue(null);
      await expect(service.update('l9', { rentAmount: 1200 })).rejects.toThrow(
        NotFoundException,
      );
    });

    it.each([LeaseStatus.DRAFT, LeaseStatus.TERMINATED, LeaseStatus.EXPIRED])(
      '状态为 %s 时拒绝变更',
      async (status) => {
        leasesRepo.findOne.mockResolvedValue({ ...activeLease, status });
        await expect(
          service.update('lease1', { rentAmount: 1200 }),
        ).rejects.toThrow(BadRequestException);
        expect(dataSource.transaction).not.toHaveBeenCalled();
      },
    );

    it('ACTIVE 租约更新租金与水电单价', async () => {
      leasesRepo.findOne.mockResolvedValue(activeLease);
      await service.update('lease1', {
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
      txFeeTypeRepo.findBy.mockResolvedValue([{ id: 'ft1', name: '卫生费' }]);
      await service.update('lease1', {
        fees: [{ feeTypeId: 'ft1', amount: 10 }],
      });
      expect(txFeeRepo.softDelete).toHaveBeenCalledWith({ leaseId: 'lease1' });
      expect(txFeeRepo.save).toHaveBeenCalledWith([
        expect.objectContaining({
          leaseId: 'lease1',
          feeTypeId: 'ft1',
          name: '卫生费',
          type: null,
          amount: 10,
        }),
      ]);
    });
  });
});
