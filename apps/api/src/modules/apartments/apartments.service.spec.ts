import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, ILike, Not } from 'typeorm';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../master-leases/entities/master-lease.entity';
import { MasterLeaseLifecycleService } from '../master-leases';
import { Lease, LeaseStatus } from '../leases/entities/lease.entity';
import {
  ApartmentsService,
  computeApartmentStatus,
} from './apartments.service';
import {
  Apartment,
  ApartmentOperationStatus,
  ApartmentStatus,
} from './entities/apartment.entity';
import { RoomLifecycleService } from './services/room-lifecycle.service';

describe('ApartmentsService', () => {
  let service: ApartmentsService;
  let roomLifecycle: { releaseOccupiedRooms: jest.Mock };
  let masterLeaseLifecycle: { markDelivered: jest.Mock };
  let apartmentsRepository: {
    find: jest.Mock;
    findAndCount: jest.Mock;
    findOne: jest.Mock;
    count: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    softDelete: jest.Mock;
  };
  let leasesRepository: { count: jest.Mock };
  let dataSource: {
    getRepository: jest.Mock;
    transaction: jest.Mock;
  };

  beforeEach(async () => {
    apartmentsRepository = {
      find: jest.fn(),
      findAndCount: jest.fn(),
      findOne: jest.fn(),
      count: jest.fn(),
      create: jest.fn((data) => data),
      save: jest.fn((data) => Promise.resolve({ id: 'a1', ...data })),
      update: jest.fn(),
      softDelete: jest.fn(),
    };
    leasesRepository = { count: jest.fn() };
    dataSource = { getRepository: jest.fn(), transaction: jest.fn() };
    roomLifecycle = { releaseOccupiedRooms: jest.fn() };
    masterLeaseLifecycle = { markDelivered: jest.fn() };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ApartmentsService,
        {
          provide: getRepositoryToken(Apartment),
          useValue: apartmentsRepository,
        },
        { provide: getRepositoryToken(Lease), useValue: leasesRepository },
        { provide: DataSource, useValue: dataSource },
        { provide: RoomLifecycleService, useValue: roomLifecycle },
        {
          provide: MasterLeaseLifecycleService,
          useValue: masterLeaseLifecycle,
        },
      ],
    }).compile();
    service = module.get(ApartmentsService);
  });

  describe('list', () => {
    it('分页返回公寓及其可见房间', async () => {
      apartmentsRepository.findAndCount.mockResolvedValue([
        [{ id: 'a1', rooms: [] }],
        1,
      ]);
      const result = await service.list({});
      expect(apartmentsRepository.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({
          relations: { rooms: true },
          skip: 0,
          take: 20,
        }),
      );
      expect(result.items).toHaveLength(1);
      expect(result.total).toBe(1);
    });
  });

  describe('create', () => {
    const dto = { name: '幸福里公寓', address: 'xx路1号' };

    it('名称可用时创建成功', async () => {
      apartmentsRepository.count.mockResolvedValue(0);
      const apartment = await service.create(dto);
      expect(apartment.id).toBe('a1');
      expect(apartmentsRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ name: dto.name }),
      );
    });

    it('名称重复（忽略大小写）时抛出 409', async () => {
      apartmentsRepository.count.mockResolvedValue(1);
      await expect(service.create(dto)).rejects.toThrow(ConflictException);
      expect(apartmentsRepository.count).toHaveBeenCalledWith({
        where: { name: ILike(dto.name) },
      });
    });
  });

  describe('getById', () => {
    it('返回公寓', async () => {
      apartmentsRepository.findOne.mockResolvedValue({ id: 'a1' });
      const apartment = await service.getById('a1');
      expect(apartment.id).toBe('a1');
    });

    it('不存在时抛出 404', async () => {
      apartmentsRepository.findOne.mockResolvedValue(null);
      await expect(service.getById('a9')).rejects.toThrow(NotFoundException);
    });
  });

  describe('update', () => {
    it('更新字段', async () => {
      apartmentsRepository.findOne.mockResolvedValue({
        id: 'a1',
        name: '旧名称',
      });
      await service.update('a1', { address: '新地址' });
      expect(apartmentsRepository.update).toHaveBeenCalledWith('a1', {
        address: '新地址',
      });
    });

    it('改名与其他公寓重复时抛出 409', async () => {
      apartmentsRepository.findOne.mockResolvedValue({
        id: 'a1',
        name: '旧名称',
      });
      apartmentsRepository.count.mockResolvedValue(1);
      await expect(service.update('a1', { name: '新名称' })).rejects.toThrow(
        ConflictException,
      );
      expect(apartmentsRepository.count).toHaveBeenCalledWith({
        where: {
          name: ILike('新名称'),
          id: Not('a1'),
        },
      });
    });

    it('名称未变化时不做唯一性检查', async () => {
      apartmentsRepository.findOne.mockResolvedValue({
        id: 'a1',
        name: '旧名称',
      });
      await service.update('a1', { name: '旧名称' });
      expect(apartmentsRepository.count).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('无生效租约时软删除', async () => {
      apartmentsRepository.findOne.mockResolvedValue({ id: 'a1' });
      leasesRepository.count.mockResolvedValue(0);
      await service.remove('a1');
      expect(apartmentsRepository.softDelete).toHaveBeenCalledWith('a1');
    });

    it('存在生效租约时拒绝删除', async () => {
      apartmentsRepository.findOne.mockResolvedValue({ id: 'a1' });
      leasesRepository.count.mockResolvedValue(2);
      await expect(service.remove('a1')).rejects.toThrow(BadRequestException);
      expect(leasesRepository.count).toHaveBeenCalledWith({
        where: {
          room: { apartmentId: 'a1' },
          status: LeaseStatus.ACTIVE,
        },
      });
    });
  });

  describe('computeApartmentStatus', () => {
    it('合同终止时返回 TERMINATED', () => {
      expect(
        computeApartmentStatus(
          MasterLeaseStatus.TERMINATED,
          null,
          null,
          new Date(),
        ),
      ).toBe(ApartmentStatus.TERMINATED);
    });

    it('合同草稿时返回 DRAFT', () => {
      expect(
        computeApartmentStatus(MasterLeaseStatus.DRAFT, null, null, new Date()),
      ).toBe(ApartmentStatus.DRAFT);
    });

    it('已实际交付时返回 DELIVERED', () => {
      expect(
        computeApartmentStatus(
          MasterLeaseStatus.ACTIVE,
          new Date('2025-01-01'),
          new Date(),
          new Date('2024-12-01'),
        ),
      ).toBe(ApartmentStatus.DELIVERED);
    });

    it('未到约定交付日时返回 PENDING_DELIVERY', () => {
      expect(
        computeApartmentStatus(
          MasterLeaseStatus.ACTIVE,
          new Date('2025-01-01'),
          null,
          new Date('2024-12-01'),
        ),
      ).toBe(ApartmentStatus.PENDING_DELIVERY);
    });

    it('已到约定交付日但未交付时返回 DELIVERY_OVERDUE', () => {
      expect(
        computeApartmentStatus(
          MasterLeaseStatus.ACTIVE,
          new Date('2024-12-01'),
          null,
          new Date('2024-12-02'),
        ),
      ).toBe(ApartmentStatus.DELIVERY_OVERDUE);
    });
  });

  describe('updateOperationStatus', () => {
    it('已交付公寓可标记为装修中', async () => {
      apartmentsRepository.findOne.mockResolvedValue({
        id: 'a1',
        status: ApartmentStatus.DELIVERED,
      });
      await service.updateOperationStatus(
        'a1',
        ApartmentOperationStatus.RENOVATING,
      );
      expect(apartmentsRepository.update).toHaveBeenCalledWith('a1', {
        operationStatus: ApartmentOperationStatus.RENOVATING,
      });
    });

    it('非已交付公寓不可标记为装修中', async () => {
      apartmentsRepository.findOne.mockResolvedValue({
        id: 'a1',
        status: ApartmentStatus.DRAFT,
      });
      await expect(
        service.updateOperationStatus(
          'a1',
          ApartmentOperationStatus.RENOVATING,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('assertApartmentEditable', () => {
    it.each([
      ApartmentStatus.DRAFT,
      ApartmentStatus.PENDING_DELIVERY,
      ApartmentStatus.DELIVERY_OVERDUE,
      ApartmentStatus.DELIVERED,
    ])('%s 状态允许维护房间', async (status) => {
      apartmentsRepository.findOne.mockResolvedValue({ id: 'a1', status });
      await expect(
        service.assertApartmentEditable('a1'),
      ).resolves.toBeDefined();
    });

    it('TERMINATED 状态不允许维护房间', async () => {
      apartmentsRepository.findOne.mockResolvedValue({
        id: 'a1',
        status: ApartmentStatus.TERMINATED,
      });
      await expect(service.assertApartmentEditable('a1')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('assertApartmentRentable', () => {
    it('已交付且正常经营可出租', async () => {
      apartmentsRepository.findOne.mockResolvedValue({
        id: 'a1',
        status: ApartmentStatus.DELIVERED,
        operationStatus: ApartmentOperationStatus.NORMAL,
      });
      await expect(
        service.assertApartmentRentable('a1'),
      ).resolves.toBeDefined();
    });

    it('未交付公寓不可出租', async () => {
      apartmentsRepository.findOne.mockResolvedValue({
        id: 'a1',
        status: ApartmentStatus.PENDING_DELIVERY,
      });
      await expect(service.assertApartmentRentable('a1')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('装修中公寓不可出租', async () => {
      apartmentsRepository.findOne.mockResolvedValue({
        id: 'a1',
        status: ApartmentStatus.DELIVERED,
        operationStatus: ApartmentOperationStatus.RENOVATING,
      });
      await expect(service.assertApartmentRentable('a1')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('deliver', () => {
    it('待交付公寓确认交付后置为 DELIVERED', async () => {
      apartmentsRepository.findOne.mockResolvedValue({
        id: 'a1',
        status: ApartmentStatus.PENDING_DELIVERY,
        currentMasterLeaseId: 'ml1',
      });
      const masterLeaseRepo = {
        findOne: jest.fn().mockResolvedValue({ id: 'ml1', apartmentId: 'a1' }),
        update: jest.fn(),
      };
      const repoMap = new Map<unknown, unknown>([
        [Apartment, apartmentsRepository],
        [MasterLease, masterLeaseRepo],
      ]);
      dataSource.getRepository = jest.fn((entity) => repoMap.get(entity));
      dataSource.transaction = jest.fn((cb) =>
        cb({
          getRepository: (entity: unknown) => repoMap.get(entity),
        }),
      );

      await service.deliver('a1');

      expect(masterLeaseLifecycle.markDelivered).toHaveBeenCalledWith(
        expect.anything(),
        'ml1',
        expect.any(Date),
      );
      expect(apartmentsRepository.update).toHaveBeenCalledWith('a1', {
        status: ApartmentStatus.DELIVERED,
      });
    });

    it('无当前合同时拒绝交付', async () => {
      apartmentsRepository.findOne.mockResolvedValue({
        id: 'a1',
        status: ApartmentStatus.PENDING_DELIVERY,
        currentMasterLeaseId: null,
      });
      await expect(service.deliver('a1')).rejects.toThrow(BadRequestException);
    });

    it('非待交付/逾期状态不可确认交付', async () => {
      apartmentsRepository.findOne.mockResolvedValue({
        id: 'a1',
        status: ApartmentStatus.DRAFT,
      });
      await expect(service.deliver('a1')).rejects.toThrow(BadRequestException);
    });
  });

  describe('terminateApartment', () => {
    it('清空合同指针、公寓置终态并释放仍占用房间', async () => {
      await service.terminateApartment('a1', {
        getRepository: () => apartmentsRepository,
      } as never);

      expect(apartmentsRepository.update).toHaveBeenCalledWith('a1', {
        currentMasterLeaseId: null,
        status: ApartmentStatus.TERMINATED,
        operationStatus: ApartmentOperationStatus.NORMAL,
      });
      expect(roomLifecycle.releaseOccupiedRooms).toHaveBeenCalledWith(
        expect.anything(),
        'a1',
      );
    });
  });
});
