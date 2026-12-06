import { PropertyRoomRecords, ApartmentsService } from '../apartments';
import { RentalPropertiesService } from './rental-properties.service';
import { WorkOrderAvailabilityService } from '../work-orders';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, In } from 'typeorm';
import { Lease } from '../leases/entities/lease.entity';
import { ApartmentStatus } from '../apartments/entities/apartment.entity';
import { Room, RoomStatus } from '../apartments/entities/room.entity';
import { RoomLifecycleService } from './room-lifecycle.service';
import { RoomsService } from './rooms.service';

describe('RoomsService', () => {
  let rental: RentalPropertiesService;
  let service: RoomsService;
  let roomsRepository: {
    manager: { query: jest.Mock };
    find: jest.Mock;
    findAndCount: jest.Mock;
    findOne: jest.Mock;
    count: jest.Mock;
    existsBy: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    softDelete: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let apartmentsService: {
    getById: jest.Mock;
    assertApartmentEditable: jest.Mock;
  };
  let leasesRepository: { count: jest.Mock };

  beforeEach(async () => {
    roomsRepository = {
      manager: { query: jest.fn().mockResolvedValue([]) },
      find: jest.fn(),
      findAndCount: jest.fn(),
      findOne: jest.fn(),
      count: jest.fn(),
      existsBy: jest.fn().mockResolvedValue(false),
      create: jest.fn((data) => data),
      save: jest.fn((data) => Promise.resolve(data)),
      update: jest.fn(),
      softDelete: jest.fn(),
      createQueryBuilder: jest.fn(),
    };
    apartmentsService = {
      getById: jest.fn(),
      assertApartmentEditable: jest.fn().mockResolvedValue({
        id: 'a1',
        status: ApartmentStatus.OPERATING,
      }),
    };
    leasesRepository = { count: jest.fn() };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        { provide: PropertyRoomRecords, useExisting: RoomLifecycleService },
        RentalPropertiesService,
        {
          provide: WorkOrderAvailabilityService,
          useValue: {
            blockedRoomIds: jest.fn().mockResolvedValue([]),
            affectedApartmentIds: jest.fn().mockResolvedValue(new Set()),
          },
        },
        RoomsService,
        RoomLifecycleService,
        { provide: getRepositoryToken(Room), useValue: roomsRepository },
        { provide: ApartmentsService, useValue: apartmentsService },
        {
          provide: DataSource,
          useValue: {
            transaction: jest.fn((callback) =>
              callback({
                query: jest.fn().mockResolvedValue([{ share: 0.5 }]),
                getRepository: (entity: unknown) =>
                  entity === Lease ? leasesRepository : roomsRepository,
              }),
            ),
          },
        },
      ],
    }).compile();
    rental = module.get(RentalPropertiesService);
    service = module.get(RoomsService);
  });

  describe('list', () => {
    it('分页返回房间列表（含所属公寓）', async () => {
      roomsRepository.findAndCount.mockResolvedValue([[{ id: 'r1' }], 1]);
      const result = await service.list({});
      expect(roomsRepository.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({
          relations: { apartment: true },
          skip: 0,
          take: 20,
        }),
      );
      expect(result.items).toHaveLength(1);
      expect(result.total).toBe(1);
    });
  });

  describe('listOptions', () => {
    it('排序必须用属性名：join+分页时原生列名会被 distinct 子查询映射成非法 SQL', async () => {
      const orderBy = jest.fn().mockReturnThis();
      roomsRepository.createQueryBuilder.mockReturnValue({
        innerJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy,
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest
          .fn()
          .mockResolvedValue([
            [{ id: 'r1', apartment: { name: '百福公寓' } }],
            1,
          ]),
      });
      await service.listOptions({});
      expect(orderBy).toHaveBeenCalledWith('room.createdAt', 'DESC');
    });
  });

  describe('getById', () => {
    it('房间不存在时抛出 404', async () => {
      roomsRepository.findOne.mockResolvedValue(null);
      await expect(service.getById('r9')).rejects.toThrow(NotFoundException);
    });
  });

  describe('batchCreate', () => {
    const rooms = [
      { roomNo: '101', bedroomCount: 1, livingRoomCount: 1 },
      { roomNo: '101', bedroomCount: 2, livingRoomCount: 1 },
      { roomNo: '102' },
      { roomNo: '103', bedroomCount: 1, livingRoomCount: 0 },
    ];

    it('输入去重并跳过已存在的房间号', async () => {
      apartmentsService.getById.mockResolvedValue({ id: 'a1' });
      roomsRepository.find.mockResolvedValue([{ roomNo: '103' }]);
      const created = await service.batchCreate('a1', rooms);
      expect(roomsRepository.find).toHaveBeenCalledWith({
        where: { apartmentId: 'a1', roomNo: In(['101', '102', '103']) },
      });
      expect(roomsRepository.save).toHaveBeenCalledWith([
        expect.objectContaining({
          roomNo: '101',
          bedroomCount: 1,
          livingRoomCount: 1,
        }),
        expect.objectContaining({ roomNo: '102' }),
      ]);
      expect(created).toHaveLength(2);
    });

    it('公寓不存在时抛出 404', async () => {
      apartmentsService.assertApartmentEditable.mockRejectedValue(
        new NotFoundException('公寓不存在'),
      );
      await expect(service.batchCreate('a9', rooms)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    it('更新房间字段', async () => {
      roomsRepository.findOne.mockResolvedValue({
        id: 'r1',
        roomNo: '101',
        status: RoomStatus.VACANT,
      });
      await service.update('r1', { bedroomCount: 2, livingRoomCount: 1 });
      expect(roomsRepository.update).toHaveBeenCalledWith('r1', {
        bedroomCount: 2,
        livingRoomCount: 1,
      });
    });

    it('已租房间不能直接改为空置', async () => {
      roomsRepository.findOne.mockResolvedValue({
        id: 'r1',
        roomNo: '101',
        status: RoomStatus.OCCUPIED,
      });
      await expect(
        service.update('r1', { status: RoomStatus.VACANT }),
      ).rejects.toThrow(BadRequestException);
    });

    it('改为与其他房间相同的房间号时抛出 409', async () => {
      roomsRepository.findOne.mockResolvedValue({
        id: 'r1',
        roomNo: '101',
        apartmentId: 'a1',
        status: RoomStatus.VACANT,
      });
      roomsRepository.count.mockResolvedValue(1);
      await expect(service.update('r1', { roomNo: '102' })).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('remove', () => {
    it('无生效租约时软删除', async () => {
      roomsRepository.findOne.mockResolvedValue({
        id: 'r1',
        apartmentId: 'a1',
      });
      roomsRepository.find.mockResolvedValue([]);
      leasesRepository.count.mockResolvedValue(0);
      await rental.removeRoom('r1');
      expect(roomsRepository.softDelete).toHaveBeenCalledWith('r1');
    });

    it('存在生效租约时拒绝删除', async () => {
      roomsRepository.findOne.mockResolvedValue({
        id: 'r1',
        apartmentId: 'a1',
      });
      roomsRepository.find.mockResolvedValue([]);
      leasesRepository.count.mockResolvedValue(1);
      await expect(rental.removeRoom('r1')).rejects.toThrow(
        BadRequestException,
      );
      expect(leasesRepository.count).toHaveBeenCalledWith({
        where: {
          roomId: 'r1',
          occupiesRoom: true,
        },
      });
    });
  });
});
