import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Tenant } from './entities/tenant.entity';
import { TenantsService } from './tenants.service';

describe('TenantsService', () => {
  let service: TenantsService;
  let tenantsRepository: {
    find: jest.Mock;
    findAndCount: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    softDelete: jest.Mock;
  };

  beforeEach(async () => {
    tenantsRepository = {
      find: jest.fn(),
      findAndCount: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn((data) => data),
      save: jest.fn((data) => Promise.resolve({ id: 't1', ...data })),
      update: jest.fn(),
      softDelete: jest.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TenantsService,
        { provide: getRepositoryToken(Tenant), useValue: tenantsRepository },
      ],
    }).compile();
    service = module.get(TenantsService);
  });

  describe('list', () => {
    it('列出租客，支持姓名/手机号关键字过滤', async () => {
      tenantsRepository.findAndCount.mockResolvedValue([[{ id: 't1' }], 1]);
      const result = await service.list();
      expect(result.items).toHaveLength(1);
      expect(result.total).toBe(1);
      expect(tenantsRepository.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({ where: {} }),
      );

      await service.list('张');
      expect(tenantsRepository.findAndCount).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: expect.arrayContaining([
            expect.objectContaining({ name: expect.anything() }),
          ]),
        }),
      );
    });
  });

  describe('create', () => {
    const dto = { name: '张三', phone: '13800000000' };

    it('创建租客', async () => {
      tenantsRepository.findOne.mockResolvedValue(null);
      const tenant = await service.create(dto);
      expect(tenant.id).toBe('t1');
      expect(tenantsRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ ...dto }),
      );
    });

    it('同手机号已存在时抛出 409', async () => {
      tenantsRepository.findOne.mockResolvedValue({ id: 't9' });
      await expect(service.create(dto)).rejects.toThrow(ConflictException);
    });
  });

  describe('getById', () => {
    it('不存在时抛出 404', async () => {
      tenantsRepository.findOne.mockResolvedValue(null);
      await expect(service.getById('t9')).rejects.toThrow(NotFoundException);
    });
  });

  describe('update', () => {
    it('更新租客信息', async () => {
      tenantsRepository.findOne.mockResolvedValueOnce({
        id: 't1',
        phone: '13800000000',
      });
      await service.update('t1', { name: '李四' });
      expect(tenantsRepository.update).toHaveBeenCalledWith('t1', {
        name: '李四',
      });
    });

    it('改手机号与他人重复时抛出 409', async () => {
      tenantsRepository.findOne
        .mockResolvedValueOnce({ id: 't1', phone: '13800000000' })
        .mockResolvedValueOnce({ id: 't2' });
      await expect(
        service.update('t1', { phone: '13900000000' }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('remove', () => {
    it('软删除租客', async () => {
      tenantsRepository.findOne.mockResolvedValue({ id: 't1' });
      await service.remove('t1');
      expect(tenantsRepository.softDelete).toHaveBeenCalledWith('t1');
    });
  });
});
