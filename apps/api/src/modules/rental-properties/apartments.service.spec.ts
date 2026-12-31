import { ApartmentsService } from '../apartments';
import { WorkOrderAvailabilityService } from '../work-orders';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  Apartment,
  ApartmentStatus,
} from '../apartments/entities/apartment.entity';

describe('ApartmentsService', () => {
  let service: ApartmentsService;
  const update = jest.fn();
  const query = jest.fn();
  const manager = { getRepository: () => ({ update }), query };
  const apartmentsRepository = {
    findOne: jest.fn(),
    update,
    query,
    manager: {
      transaction: (run: (m: typeof manager) => Promise<void>) => run(manager),
    },
  };

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [
        ApartmentsService,
        {
          provide: getRepositoryToken(Apartment),
          useValue: apartmentsRepository,
        },
        {
          provide: WorkOrderAvailabilityService,
          useValue: {
            blockedRoomIds: jest.fn().mockResolvedValue([]),
            affectedApartmentIds: jest.fn().mockResolvedValue(new Set()),
          },
        },
      ],
    }).compile();
    service = module.get(ApartmentsService);
  });

  describe('getById', () => {
    it('返回公寓', async () => {
      apartmentsRepository.findOne.mockResolvedValue({ id: 'a1' });
      query.mockResolvedValueOnce([
        { address: '旧地址', addressDetail: '旧地址' },
      ]);
      const apartment = await service.getById('a1');
      expect(apartment.addressDetail).toBe('旧地址');
      expect(apartment.id).toBe('a1');
    });

    it('不存在时抛出 404', async () => {
      apartmentsRepository.findOne.mockResolvedValue(null);
      await expect(service.getById('a9')).rejects.toThrow(NotFoundException);
    });
  });

  describe('update', () => {
    it('同名公寓可独立修改资料', async () => {
      apartmentsRepository.update.mockResolvedValue({ affected: 1 });
      const data = { address: '新地址', name: '同名公寓' };
      await service.update('a1', data);
      expect(apartmentsRepository.update).toHaveBeenCalledWith('a1', data);
      expect(query).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE apartments'),
        ['a1', null, null, null, '新地址'],
      );
    });
    it('未命中当前公寓时返回 404', async () => {
      apartmentsRepository.update.mockResolvedValue({ affected: 0 });
      await expect(service.update('a2', { name: '其他公寓' })).rejects.toThrow(
        NotFoundException,
      );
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
