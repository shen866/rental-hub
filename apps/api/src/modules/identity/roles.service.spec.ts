/* eslint-disable @typescript-eslint/unbound-method */
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditService } from '../audit';
import { User } from './entities/user.entity';
import { Role } from './entities/role.entity';
import { PERMISSIONS } from './permissions.constants';
import { RolesService } from './roles.service';

describe('RolesService', () => {
  let service: RolesService;
  let rolesRepo: jest.Mocked<Repository<Role>>;
  let usersRepo: jest.Mocked<Repository<User>>;

  const customRole: Role = {
    id: 'role-custom',
    code: 'custom_1000',
    name: '自定义角色',
    description: null,
    permissions: [PERMISSIONS.APARTMENT_VIEW],
    system: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const systemRole: Role = {
    id: 'role-owner',
    code: 'owner',
    name: '所有者',
    description: '全部系统权限',
    permissions: ['*'],
    system: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(async () => {
    rolesRepo = {
      create: jest.fn((data) => data) as never,
      save: jest.fn((data) =>
        Promise.resolve({ id: 'generated-id', ...data }),
      ) as never,
      findOneBy: jest.fn(),
      findOneOrFail: jest.fn().mockResolvedValue(customRole),
      find: jest.fn(),
      findAndCount: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    } as unknown as jest.Mocked<Repository<Role>>;

    Object.defineProperty(rolesRepo, 'manager', {
      value: {
        transaction: (callback: (manager: unknown) => Promise<unknown>) =>
          callback({ getRepository: () => rolesRepo, query: jest.fn() }),
      },
    });

    usersRepo = {
      count: jest.fn(),
    } as unknown as jest.Mocked<Repository<User>>;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RolesService,
        { provide: getRepositoryToken(Role), useValue: rolesRepo },
        { provide: getRepositoryToken(User), useValue: usersRepo },
        { provide: AuditService, useValue: { record: jest.fn() } },
      ],
    }).compile();

    service = module.get(RolesService);
  });

  // ── 启动引导 ──────────────────────────────────────────

  describe('ensureSystemRoles', () => {
    it('同步所有者、管理员、租房管家和合伙人', async () => {
      rolesRepo.findOneBy.mockResolvedValue(null);
      await service.ensureSystemRoles();
      expect(rolesRepo.findOneBy).toHaveBeenCalledTimes(4);
      expect(rolesRepo.save).toHaveBeenCalledTimes(4);
      expect(rolesRepo.save.mock.calls.map((c) => (c[0] as Role).code)).toEqual(
        ['owner', 'administrator', 'operator', 'partner'],
      );
    });

    it('已有系统角色也同步最新权限，不保留旧高风险权限', async () => {
      rolesRepo.findOneBy.mockResolvedValue(systemRole);
      await service.ensureSystemRoles();
      expect(rolesRepo.save).toHaveBeenCalledTimes(4);
      const manager = rolesRepo.save.mock.calls.find(
        (call) => (call[0] as Role).code === 'operator',
      )?.[0] as Role;
      const administrator = rolesRepo.save.mock.calls
        .map(([role]) => role as Role)
        .find((role) => role.code === 'administrator');
      expect(administrator?.permissions).toEqual(
        expect.arrayContaining([
          'room:manage',
          'bill:adjust',
          'expense:adjust',
          'disbursement:pay',
          'disbursement:correct',
          'settings:manage',
        ]),
      );
      expect(manager.permissions).toEqual(
        expect.arrayContaining([
          'room:view',
          'lease:manage',
          'payment:collect',
          'meter:record',
          'bill:manage',
        ]),
      );
      for (const code of [
        'room:manage',
        'expense:adjust',
        'bill:adjust',
        'disbursement:pay',
        'disbursement:correct',
        'settings:manage',
      ])
        expect(manager.permissions).not.toContain(code);
      expect(manager.permissions).not.toContain('bill:void');
      expect(manager.permissions).not.toContain('bill:write_off');
      expect(manager.permissions).not.toContain('data:export');
    });
  });

  describe('onApplicationBootstrap', () => {
    it('确保系统角色就绪', async () => {
      rolesRepo.findOneBy.mockResolvedValue(null);

      await service.onApplicationBootstrap();

      expect(rolesRepo.findOneBy).toHaveBeenCalledTimes(4);
      expect(rolesRepo.save).toHaveBeenCalledTimes(4);
    });
  });

  // ── 查询 ──────────────────────────────────────────────

  describe('listRoles', () => {
    it('按创建时间升序分页返回全部角色', async () => {
      const roles = [systemRole, customRole];
      rolesRepo.findAndCount.mockResolvedValue([roles, roles.length]);

      const result = await service.listRoles({});

      expect(result).toEqual({ items: roles, total: roles.length });
      expect(rolesRepo.findAndCount).toHaveBeenCalledWith({
        where: {},
        order: { createdAt: 'ASC' },
        skip: 0,
        take: 20,
      });
    });
  });

  describe('findByCode', () => {
    it('按编码查找角色', async () => {
      rolesRepo.findOneBy.mockResolvedValue(systemRole);

      const result = await service.findByCode('owner');

      expect(result).toEqual(systemRole);
      expect(rolesRepo.findOneBy).toHaveBeenCalledWith({ code: 'owner' });
    });

    it('不存在时返回 null', async () => {
      rolesRepo.findOneBy.mockResolvedValue(null);

      await expect(service.findByCode('unknown')).resolves.toBeNull();
    });
  });

  describe('findById', () => {
    it('按 ID 查找角色', async () => {
      rolesRepo.findOneBy.mockResolvedValue(customRole);

      const result = await service.findById('role-custom');

      expect(result).toEqual(customRole);
      expect(rolesRepo.findOneBy).toHaveBeenCalledWith({ id: 'role-custom' });
    });
  });

  // ── 创建 ──────────────────────────────────────────────

  describe('createRole', () => {
    it('付款岗位自动带上应付查看且不附带调账或付款纠错', async () => {
      const role = await service.createRole({
        name: '出纳',
        permissions: ['disbursement:pay', 'expense:view'],
      });
      expect(role.permissions).toEqual(['disbursement:pay', 'expense:view']);
      const adjuster = await service.createRole({
        name: '调账',
        permissions: ['bill:adjust'],
      });
      expect(adjuster.permissions).toEqual(['bill:adjust', 'bill:view']);
    });
    it('创建自定义角色，code 为 custom_ 前缀', async () => {
      const result = await service.createRole({
        name: '新角色',
        description: '测试',
        permissions: [PERMISSIONS.BILL_VIEW],
      });

      expect(rolesRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: '新角色',
          description: '测试',
          permissions: [PERMISSIONS.BILL_VIEW],
          system: false,
        }),
      );
      expect((rolesRepo.create.mock.calls[0][0] as Role).code).toMatch(
        /^custom_/,
      );
      expect(result.id).toBe('generated-id');
    });

    it('description 缺省为 null', async () => {
      await service.createRole({
        name: '无描述',
        permissions: [],
      });

      expect(rolesRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ description: null }),
      );
    });
  });

  // ── 更新 ──────────────────────────────────────────────

  describe('updateRole', () => {
    it('更新自定义角色', async () => {
      rolesRepo.findOneBy.mockResolvedValue(customRole);

      await service.updateRole('role-custom', { name: '新名称' });

      expect(rolesRepo.update).toHaveBeenCalledWith('role-custom', {
        name: '新名称',
        updatedAt: expect.any(Date),
      });
    });

    it('角色不存在时抛出 NotFoundException', async () => {
      rolesRepo.findOneBy.mockResolvedValue(null);

      await expect(
        service.updateRole('nonexistent', { name: 'x' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('系统预置角色不可修改', async () => {
      rolesRepo.findOneBy.mockResolvedValue(systemRole);

      await expect(
        service.updateRole('role-owner', { name: 'x' }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ── 删除 ──────────────────────────────────────────────

  describe('deleteRole', () => {
    it('删除无活跃用户的自定义角色', async () => {
      rolesRepo.findOneBy.mockResolvedValue(customRole);
      usersRepo.count.mockResolvedValue(0);

      await service.deleteRole('role-custom');

      expect(rolesRepo.delete).toHaveBeenCalledWith('role-custom');
    });

    it('角色不存在时抛出 NotFoundException', async () => {
      rolesRepo.findOneBy.mockResolvedValue(null);

      await expect(service.deleteRole('nonexistent')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('系统预置角色不可删除', async () => {
      rolesRepo.findOneBy.mockResolvedValue(systemRole);

      await expect(service.deleteRole('role-owner')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('仍有活跃用户时抛出 BadRequestException', async () => {
      rolesRepo.findOneBy.mockResolvedValue(customRole);
      usersRepo.count.mockResolvedValue(3);

      await expect(service.deleteRole('role-custom')).rejects.toThrow(
        BadRequestException,
      );

      expect(rolesRepo.delete).not.toHaveBeenCalled();
    });
  });
});
