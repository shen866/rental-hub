import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { LeaseQueryService } from '../leases';
import { Tenant, TenantProfileStatus } from './entities/tenant.entity';
import { TenantsService } from './tenants.service';

describe('TenantsService', () => {
  let service: TenantsService;
  const leaseQueryService = { findEffectiveByTenantIds: jest.fn() };
  let tenantsRepository: {
    manager: { transaction: jest.Mock };
    find: jest.Mock;
    findAndCount: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    softDelete: jest.Mock;
  };

  beforeEach(async () => {
    leaseQueryService.findEffectiveByTenantIds.mockResolvedValue([]);
    tenantsRepository = {
      manager: {
        transaction: jest.fn((work: (manager: object) => Promise<void>) =>
          work({ getRepository: () => tenantsRepository }),
        ),
      },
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
        { provide: LeaseQueryService, useValue: leaseQueryService },
        { provide: getRepositoryToken(Tenant), useValue: tenantsRepository },
      ],
    }).compile();
    service = module.get(TenantsService);
  });

  describe('list', () => {
    it('只查询当前页租客，聚合多间房并对未在住租客返回空列表', async () => {
      tenantsRepository.findAndCount.mockResolvedValue([
        [{ id: 't1' }, { id: 't2' }],
        2,
      ]);
      const room = { id: 'r1', roomNo: '101', apartment: { name: '幸福公寓' } };
      leaseQueryService.findEffectiveByTenantIds.mockResolvedValue([
        { tenantId: 't1', room },
        { tenantId: 't1', room },
        { tenantId: 't1', room: { ...room, id: 'r2', roomNo: '102' } },
      ]);
      const result = await service.list();
      expect(leaseQueryService.findEffectiveByTenantIds).toHaveBeenCalledWith([
        't1',
        't2',
      ]);
      expect(result.items).toEqual([
        {
          id: 't1',
          currentRooms: [
            { id: 'r1', roomNo: '101', apartmentName: '幸福公寓' },
            { id: 'r2', roomNo: '102', apartmentName: '幸福公寓' },
          ],
        },
        { id: 't2', currentRooms: [] },
      ]);
    });

    it('待补录筛选与姓名电话搜索同时作用于数据库分页', async () => {
      tenantsRepository.findAndCount.mockResolvedValue([[], 0]);
      await service.list('101', 2, 20, TenantProfileStatus.PENDING);
      expect(tenantsRepository.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.arrayContaining([
            expect.objectContaining({
              profileStatus: 'PENDING',
              name: expect.anything(),
            }),
            expect.objectContaining({
              profileStatus: 'PENDING',
              phone: expect.anything(),
            }),
          ]),
          skip: 20,
          take: 20,
        }),
      );
    });

    it('列出租客，支持姓名/手机号关键字过滤', async () => {
      tenantsRepository.findAndCount.mockResolvedValue([[{ id: 't1' }], 1]);
      const result = await service.list();
      expect(result.items).toHaveLength(1);
      expect(result.total).toBe(1);
      expect(tenantsRepository.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.any(Array) }),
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
    const dto = { name: '张三', phone: '19900000000' };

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
    const placeholder = {
      id: 't1',
      name: null,
      phone: null,
      profileStatus: 'PENDING',
    };

    it('姓名手机号补全后解除标记，沿用原租客 ID', async () => {
      tenantsRepository.findOne
        .mockResolvedValueOnce(placeholder)
        .mockResolvedValueOnce(null);
      await service.update('t1', { name: '张三', phone: '19900000000' });
      expect(tenantsRepository.update).toHaveBeenCalledWith('t1', {
        name: '张三',
        phone: '19900000000',
        profileStatus: 'COMPLETE',
      });
    });

    it.each([
      { phone: '19900000000' },
      { name: '张三' },
      { name: '   ', phone: '19900000000' },
    ])('信息未补全时保留待补录标记：%j', async (data) => {
      tenantsRepository.findOne
        .mockResolvedValueOnce(placeholder)
        .mockResolvedValueOnce(null);
      await service.update('t1', data);
      expect(tenantsRepository.update).toHaveBeenCalledWith(
        't1',
        data.name === '   ' ? { ...data, name: null } : data,
      );
    });

    it('先更新电话再补姓名也能完成补录', async () => {
      tenantsRepository.findOne.mockResolvedValueOnce({
        ...placeholder,
        phone: '19900000000',
      });
      await service.update('t1', { name: '张三' });
      expect(tenantsRepository.update).toHaveBeenCalledWith('t1', {
        name: '张三',
        profileStatus: 'COMPLETE',
      });
    });

    it('真实号码恰好属于占位号段时也能补录', async () => {
      tenantsRepository.findOne
        .mockResolvedValueOnce(placeholder)
        .mockResolvedValueOnce(null);
      await service.update('t1', { name: '待补录-张三', phone: '19900009999' });
      expect(tenantsRepository.update).toHaveBeenCalledWith('t1', {
        name: '待补录-张三',
        phone: '19900009999',
        profileStatus: 'COMPLETE',
      });
    });

    it('更新租客信息', async () => {
      tenantsRepository.findOne.mockResolvedValueOnce({
        id: 't1',
        profileStatus: TenantProfileStatus.COMPLETE,
        phone: '19900000000',
      });
      await service.update('t1', { name: '李四' });
      expect(tenantsRepository.update).toHaveBeenCalledWith('t1', {
        name: '李四',
      });
    });

    it('改手机号与他人重复时抛出 409', async () => {
      tenantsRepository.findOne
        .mockResolvedValueOnce({ id: 't1', name: '张三', phone: '19900000000' })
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
