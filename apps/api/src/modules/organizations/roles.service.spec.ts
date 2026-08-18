import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { OrgMember } from './entities/org-member.entity';
import { Role } from './entities/role.entity';
import { PERMISSIONS } from './permissions.constants';
import { RolesService } from './roles.service';

describe('RolesService', () => {
  let service: RolesService;
  let rolesRepository: {
    upsert: jest.Mock;
    find: jest.Mock;
    findOneBy: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
  };
  let membersRepository: { count: jest.Mock };

  beforeEach(async () => {
    rolesRepository = {
      upsert: jest.fn(),
      find: jest.fn(),
      findOneBy: jest.fn(),
      create: jest.fn((data) => data),
      save: jest.fn((data) => Promise.resolve({ id: 'r1', ...data })),
      update: jest.fn(),
      delete: jest.fn(),
    };
    membersRepository = { count: jest.fn() };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RolesService,
        { provide: getRepositoryToken(Role), useValue: rolesRepository },
        {
          provide: getRepositoryToken(OrgMember),
          useValue: membersRepository,
        },
      ],
    }).compile();
    service = module.get(RolesService);
  });

  describe('ensureSystemRoles', () => {
    it('缺失的预置角色会被插入', async () => {
      rolesRepository.findOneBy.mockResolvedValue(null);
      await service.ensureSystemRoles();
      expect(rolesRepository.save).toHaveBeenCalledTimes(3);
      const codes = rolesRepository.save.mock.calls.map(
        ([role]) => (role as Role).code,
      );
      expect(codes).toEqual(['owner', 'manager', 'readonly']);
      const owner = rolesRepository.save.mock.calls[0][0] as Role;
      expect(owner.permissions).toEqual(['*']);
      expect(owner.system).toBe(true);
      const manager = rolesRepository.save.mock.calls[1][0] as Role;
      expect(manager.permissions).toContain(PERMISSIONS.APARTMENT_MANAGE);
      expect(manager.permissions).not.toContain(PERMISSIONS.ORG_MANAGE);
      const readonly = rolesRepository.save.mock.calls[2][0] as Role;
      expect(readonly.permissions).toContain(PERMISSIONS.APARTMENT_VIEW);
      expect(readonly.permissions).not.toContain(PERMISSIONS.APARTMENT_MANAGE);
    });

    it('已存在的预置角色不会被覆盖（保留平台修改）', async () => {
      rolesRepository.findOneBy.mockResolvedValue({ id: 'r1', code: 'owner' });
      await service.ensureSystemRoles();
      expect(rolesRepository.save).not.toHaveBeenCalled();
    });
  });

  describe('listRoles', () => {
    it('返回系统角色与组织自定义角色', async () => {
      rolesRepository.find.mockResolvedValue([]);
      await service.listRoles('org1');
      expect(rolesRepository.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: [{ system: true }, { organizationId: 'org1' }],
        }),
      );
    });
  });

  describe('createRole', () => {
    it('创建组织自定义角色', async () => {
      const role = await service.createRole('org1', {
        name: '财务',
        permissions: [PERMISSIONS.BILL_VIEW],
      });
      expect(rolesRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: 'org1',
          system: false,
          permissions: [PERMISSIONS.BILL_VIEW],
        }),
      );
      expect(role.id).toBe('r1');
      expect(role.code).toMatch(/^custom_/);
    });
  });

  describe('updateRole', () => {
    it('更新自定义角色', async () => {
      rolesRepository.findOneBy.mockResolvedValue({
        id: 'r1',
        system: false,
        organizationId: 'org1',
      });
      await service.updateRole('r1', 'org1', { name: '新名称' });
      expect(rolesRepository.update).toHaveBeenCalledWith('r1', {
        name: '新名称',
      });
    });

    it('系统角色不可修改', async () => {
      rolesRepository.findOneBy.mockResolvedValue({ id: 'r1', system: true });
      await expect(
        service.updateRole('r1', 'org1', { name: 'x' }),
      ).rejects.toThrow('系统预置角色不可修改');
    });

    it('角色不存在或不属于该组织时抛出 404', async () => {
      rolesRepository.findOneBy.mockResolvedValue(null);
      await expect(
        service.updateRole('r1', 'org1', { name: 'x' }),
      ).rejects.toThrow('角色不存在');
    });
  });

  describe('deleteRole', () => {
    it('删除未被使用的自定义角色', async () => {
      rolesRepository.findOneBy.mockResolvedValue({
        id: 'r1',
        system: false,
        organizationId: 'org1',
      });
      membersRepository.count.mockResolvedValue(0);
      await service.deleteRole('r1', 'org1');
      expect(rolesRepository.delete).toHaveBeenCalledWith('r1');
    });

    it('仍有活跃成员使用时拒绝删除', async () => {
      rolesRepository.findOneBy.mockResolvedValue({
        id: 'r1',
        system: false,
        organizationId: 'org1',
      });
      membersRepository.count.mockResolvedValue(2);
      await expect(service.deleteRole('r1', 'org1')).rejects.toThrow(
        '该角色下仍有活跃成员',
      );
    });

    it('系统角色不可删除', async () => {
      rolesRepository.findOneBy.mockResolvedValue({ id: 'r1', system: true });
      await expect(service.deleteRole('r1', 'org1')).rejects.toThrow(
        '系统预置角色不可删除',
      );
    });
  });
});
