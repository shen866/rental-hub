import { PropertyRoomRecords, ApartmentsService } from '../apartments';
import { RoomsService } from './rooms.service';
import { RentalPropertiesService } from './rental-properties.service';
import { WorkOrderAvailabilityService } from '../work-orders';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, ILike, Not } from 'typeorm';
import { Lease } from '../leases/entities/lease.entity';
import {
  Apartment,
  ApartmentStatus,
} from '../apartments/entities/apartment.entity';
import { RoomLifecycleService } from './room-lifecycle.service';

describe('ApartmentsService', () => {
  let rental: RentalPropertiesService;
  let service: ApartmentsService;
  let roomLifecycle: { exitRooms: jest.Mock; activateRooms: jest.Mock };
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
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      softDelete: jest.fn(),
    };
    leasesRepository = { count: jest.fn() };
    dataSource = {
      getRepository: jest.fn().mockReturnValue(leasesRepository),
      transaction: jest.fn(),
    };
    roomLifecycle = { exitRooms: jest.fn(), activateRooms: jest.fn() };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        { provide: PropertyRoomRecords, useExisting: RoomLifecycleService },
        RentalPropertiesService,
        { provide: RoomsService, useValue: {} },
        {
          provide: WorkOrderAvailabilityService,
          useValue: {
            blockedRoomIds: jest.fn().mockResolvedValue([]),
            affectedApartmentIds: jest.fn().mockResolvedValue(new Set()),
          },
        },
        ApartmentsService,
        {
          provide: getRepositoryToken(Apartment),
          useValue: apartmentsRepository,
        },
        { provide: getRepositoryToken(Lease), useValue: leasesRepository },
        { provide: DataSource, useValue: dataSource },
        { provide: RoomLifecycleService, useValue: roomLifecycle },
      ],
    }).compile();
    rental = module.get(RentalPropertiesService);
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
      await rental.removeApartment('a1');
      expect(apartmentsRepository.softDelete).toHaveBeenCalledWith('a1');
    });

    it('存在生效租约时拒绝删除', async () => {
      apartmentsRepository.findOne.mockResolvedValue({ id: 'a1' });
      leasesRepository.count.mockResolvedValue(2);
      await expect(rental.removeApartment('a1')).rejects.toThrow(
        BadRequestException,
      );
      expect(leasesRepository.count).toHaveBeenCalledWith({
        where: {
          room: { apartmentId: 'a1' },
          occupiesRoom: true,
        },
      });
    });
  });

  describe('assertApartmentEditable', () => {
    it.each([ApartmentStatus.PREPARING, ApartmentStatus.OPERATING])(
      '%s 状态允许维护房间',
      async (status) => {
        apartmentsRepository.findOne.mockResolvedValue({ id: 'a1', status });
        await expect(
          service.assertApartmentEditable('a1'),
        ).resolves.toBeDefined();
      },
    );

    it('TERMINATED 状态不允许维护房间', async () => {
      apartmentsRepository.findOne.mockResolvedValue({
        id: 'a1',
        status: ApartmentStatus.CLOSED,
      });
      await expect(service.assertApartmentEditable('a1')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('assertApartmentRentable', () => {
    it('合同生效的公寓可出租', async () => {
      apartmentsRepository.findOne.mockResolvedValue({
        id: 'a1',
        status: ApartmentStatus.OPERATING,
        canRent: true,
      });
      await expect(
        service.assertApartmentRentable('a1'),
      ).resolves.toBeDefined();
    });

    it('合同未生效的公寓不可出租', async () => {
      apartmentsRepository.findOne.mockResolvedValue({
        id: 'a1',
        status: ApartmentStatus.PREPARING,
      });
      await expect(service.assertApartmentRentable('a1')).rejects.toThrow(
        BadRequestException,
      );
    });
  });
});
