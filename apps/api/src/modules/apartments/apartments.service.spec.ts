import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, ILike, Not } from 'typeorm';
import { Lease, LeaseStatus } from '../leases/entities/lease.entity';
import { ApartmentsService } from './apartments.service';
import { Apartment } from './entities/apartment.entity';

describe('ApartmentsService', () => {
  let service: ApartmentsService;
  let apartmentsRepository: {
    find: jest.Mock;
    findOne: jest.Mock;
    count: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    softDelete: jest.Mock;
  };
  let leasesRepository: { count: jest.Mock };

  beforeEach(async () => {
    apartmentsRepository = {
      find: jest.fn(),
      findOne: jest.fn(),
      count: jest.fn(),
      create: jest.fn((data) => data),
      save: jest.fn((data) => Promise.resolve({ id: 'a1', ...data })),
      update: jest.fn(),
      softDelete: jest.fn(),
    };
    leasesRepository = { count: jest.fn() };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ApartmentsService,
        {
          provide: getRepositoryToken(Apartment),
          useValue: apartmentsRepository,
        },
        { provide: getRepositoryToken(Lease), useValue: leasesRepository },
        { provide: DataSource, useValue: { getRepository: jest.fn() } },
      ],
    }).compile();
    service = module.get(ApartmentsService);
  });

  describe('list', () => {
    it('返回公寓及其房间', async () => {
      apartmentsRepository.find.mockResolvedValue([{ id: 'a1', rooms: [] }]);
      const result = await service.list();
      expect(apartmentsRepository.find).toHaveBeenCalledWith(
        expect.objectContaining({
          relations: { rooms: true },
        }),
      );
      expect(result).toHaveLength(1);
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
      await expect(service.create(dto)).rejects.toThrow(
        ConflictException,
      );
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
      await expect(service.getById('a9')).rejects.toThrow(
        NotFoundException,
      );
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
      await expect(
        service.update('a1', { name: '新名称' }),
      ).rejects.toThrow(ConflictException);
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
      await expect(service.remove('a1')).rejects.toThrow(
        BadRequestException,
      );
      expect(leasesRepository.count).toHaveBeenCalledWith({
        where: {
          room: { apartmentId: 'a1' },
          status: LeaseStatus.ACTIVE,
        },
      });
    });
  });
});
