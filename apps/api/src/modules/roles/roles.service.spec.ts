/* eslint-disable @typescript-eslint/unbound-method */
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../users/entities/user.entity';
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
    isTemplate: false,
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
    isTemplate: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const templateRole: Role = {
    id: 'role-tpl',
    code: 'tpl_rent_collector',
    name: '收租专员',
    description: '账单查看与收款登记',
    permissions: [
      PERMISSIONS.APARTMENT_VIEW,
      PERMISSIONS.ROOM_VIEW,
      PERMISSIONS.LEASE_VIEW,
      PERMISSIONS.BILL_VIEW,
      PERMISSIONS.BILL_MANAGE,
    ],
    system: true,
    isTemplate: true,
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
      find: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    } as unknown as jest.Mocked<Repository<Role>>;

    usersRepo = {
      count: jest.fn(),
    } as unknown as jest.Mocked<Repository<User>>;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RolesService,
        { provide: getRepositoryToken(Role), useValue: rolesRepo },
        { provide: getRepositoryToken(User), useValue: usersRepo },
      ],
    }).compile();

    service = module.get(RolesService);
  });

  // ── 启动引导 ──────────────────────────────────────────

  describe('ensureSystemRoles', () => {
    it('缺失时插入三个系统预置角色', async () => {
      rolesRepo.findOneBy.mockResolvedValue(null);

      await service.ensureSystemRoles();

      expect(rolesRepo.findOneBy).toHaveBeenCalledTimes(3);
      expect(rolesRepo.save).toHaveBeenCalledTimes(3);
      const savedCodes = rolesRepo.save.mock.calls.map(
        (c) => (c[0] as Role).code,
      );
      expect(savedCodes).toEqual(['owner', 'manager', 'readonly']);
    });

    it('已存在时跳过插入', async () => {
      rolesRepo.findOneBy.mockResolvedValue(systemRole);

      await service.ensureSystemRoles();

      expect(rolesRepo.save).not.toHaveBeenCalled();
    });

    it('部分缺失时仅插入缺失的角色', async () => {
      rolesRepo.findOneBy
        .mockResolvedValueOnce(systemRole)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null);

      await service.ensureSystemRoles();

      expect(rolesRepo.save).toHaveBeenCalledTimes(2);
    });
  });

  describe('ensureRoleTemplates', () => {
    it('缺失时插入四个角色模板', async () => {
      rolesRepo.findOneBy.mockResolvedValue(null);

      await service.ensureRoleTemplates();

      expect(rolesRepo.findOneBy).toHaveBeenCalledTimes(4);
      expect(rolesRepo.save).toHaveBeenCalledTimes(4);
      for (const call of rolesRepo.save.mock.calls) {
        const entity = call[0] as Role;
        expect(entity.system).toBe(true);
        expect(entity.isTemplate).toBe(true);
      }
    });

    it('已存在时跳过插入', async () => {
      rolesRepo.findOneBy.mockResolvedValue(templateRole);

      await service.ensureRoleTemplates();

      expect(rolesRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('onApplicationBootstrap', () => {
    it('依次确保系统角色和模板就绪', async () => {
      rolesRepo.findOneBy.mockResolvedValue(null);

      await service.onApplicationBootstrap();

      // 3 系统角色 + 4 模板 = 7 次 findOneBy
      expect(rolesRepo.findOneBy).toHaveBeenCalledTimes(7);
      expect(rolesRepo.save).toHaveBeenCalledTimes(7);
    });
  });

  // ── 查询 ──────────────────────────────────────────────

  describe('listRoles', () => {
    it('按创建时间升序返回全部角色', async () => {
      const roles = [systemRole, customRole];
      rolesRepo.find.mockResolvedValue(roles);

      const result = await service.listRoles();

      expect(result).toEqual(roles);
      expect(rolesRepo.find).toHaveBeenCalledWith({
        order: { createdAt: 'ASC' },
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

  // ── 克隆模板 ──────────────────────────────────────────

  describe('cloneTemplate', () => {
    it('从模板克隆自定义角色（使用默认名称和描述）', async () => {
      rolesRepo.findOneBy.mockResolvedValue(templateRole);

      const result = await service.cloneTemplate('tpl_rent_collector');

      expect(rolesRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: '收租专员（克隆）',
          description: '从模板「收租专员」克隆',
          permissions: templateRole.permissions,
          system: false,
        }),
      );
      expect(result.id).toBe('generated-id');
    });

    it('支持覆盖名称、描述和权限', async () => {
      rolesRepo.findOneBy.mockResolvedValue(templateRole);

      await service.cloneTemplate('tpl_rent_collector', {
        name: '自定义收租',
        description: '调整后的权限',
        permissions: [PERMISSIONS.BILL_VIEW, PERMISSIONS.BILL_MANAGE],
      });

      expect(rolesRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: '自定义收租',
          description: '调整后的权限',
          permissions: [PERMISSIONS.BILL_VIEW, PERMISSIONS.BILL_MANAGE],
        }),
      );
    });

    it('模板不存在时抛出 NotFoundException', async () => {
      rolesRepo.findOneBy.mockResolvedValue(null);

      await expect(service.cloneTemplate('tpl_nonexistent')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('非模板角色不可克隆', async () => {
      rolesRepo.findOneBy.mockResolvedValue(customRole);

      await expect(service.cloneTemplate('custom_1000')).rejects.toThrow(
        NotFoundException,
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
