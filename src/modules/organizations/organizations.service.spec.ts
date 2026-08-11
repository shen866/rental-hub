import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { UsersService } from '../users/users.service';
import { OrgMember, OrgMemberStatus } from './entities/org-member.entity';
import { Organization } from './entities/organization.entity';
import { OrganizationsService } from './organizations.service';
import { RolesService } from './roles.service';

describe('OrganizationsService', () => {
  let service: OrganizationsService;
  let orgsRepository: {
    create: jest.Mock;
    save: jest.Mock;
    findOneBy: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
  };
  let membersRepository: {
    find: jest.Mock;
    findOne: jest.Mock;
    findOneBy: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
  };
  let rolesService: { findByCode: jest.Mock; findById: jest.Mock };
  let usersService: { findByPhone: jest.Mock };

  beforeEach(async () => {
    orgsRepository = {
      create: jest.fn((data) => data),
      save: jest.fn((data) => Promise.resolve({ id: 'org1', ...data })),
      findOneBy: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    };
    membersRepository = {
      find: jest.fn(),
      findOne: jest.fn(),
      findOneBy: jest.fn(),
      create: jest.fn((data) => data),
      save: jest.fn((data) => Promise.resolve({ id: 'm1', ...data })),
      update: jest.fn(),
      delete: jest.fn(),
    };
    rolesService = { findByCode: jest.fn(), findById: jest.fn() };
    usersService = { findByPhone: jest.fn() };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrganizationsService,
        {
          provide: getRepositoryToken(Organization),
          useValue: orgsRepository,
        },
        { provide: getRepositoryToken(OrgMember), useValue: membersRepository },
        { provide: RolesService, useValue: rolesService },
        { provide: UsersService, useValue: usersService },
      ],
    }).compile();
    service = module.get(OrganizationsService);
  });

  describe('createOrganization', () => {
    it('创建组织并将创建者设为 owner 成员', async () => {
      rolesService.findByCode.mockResolvedValue({ id: 'role-owner' });
      const org = await service.createOrganization('u1', { name: '测试公寓' });
      expect(org.id).toBe('org1');
      expect(membersRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: 'org1',
          userId: 'u1',
          roleId: 'role-owner',
        }),
      );
    });
  });

  describe('listMyOrganizations', () => {
    it('返回用户的活跃组织成员记录', async () => {
      membersRepository.find.mockResolvedValue([{ id: 'm1' }]);
      const result = await service.listMyOrganizations('u1');
      expect(membersRepository.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'u1', status: OrgMemberStatus.ACTIVE },
        }),
      );
      expect(result).toHaveLength(1);
    });
  });

  describe('assertActiveMember', () => {
    it('活跃成员返回成员记录', async () => {
      membersRepository.findOne.mockResolvedValue({
        id: 'm1',
        role: { permissions: ['*'] },
      });
      const member = await service.assertActiveMember('org1', 'u1');
      expect(member.id).toBe('m1');
    });

    it('非成员抛出 403', async () => {
      membersRepository.findOne.mockResolvedValue(null);
      await expect(service.assertActiveMember('org1', 'u1')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('updateOrganization', () => {
    it('成员可更新组织名称', async () => {
      membersRepository.findOne.mockResolvedValue({
        id: 'm1',
        role: { permissions: ['org:manage'] },
      });
      orgsRepository.findOneBy.mockResolvedValue({ id: 'org1' });
      await service.updateOrganization('org1', 'u1', { name: '新名称' });
      expect(orgsRepository.update).toHaveBeenCalledWith('org1', {
        name: '新名称',
      });
    });

    it('缺少 org:manage 权限抛出 403', async () => {
      membersRepository.findOne.mockResolvedValue({
        id: 'm1',
        role: { permissions: ['apartment:view'] },
      });
      await expect(
        service.updateOrganization('org1', 'u1', { name: 'x' }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('addMember', () => {
    beforeEach(() => {
      membersRepository.findOne.mockResolvedValue({
        id: 'm1',
        role: { permissions: ['member:manage'] },
      });
      rolesService.findById.mockResolvedValue({ id: 'role1', system: true });
      usersService.findByPhone.mockResolvedValue({ id: 'u2' });
    });

    it('按手机号添加成员', async () => {
      membersRepository.findOneBy.mockResolvedValue(null);
      const member = await service.addMember('org1', 'u1', {
        phone: '13900000000',
        roleId: 'role1',
      });
      expect(member.id).toBe('m1');
      expect(membersRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'u2', roleId: 'role1' }),
      );
    });

    it('被添加用户不存在抛出 404', async () => {
      usersService.findByPhone.mockResolvedValue(null);
      await expect(
        service.addMember('org1', 'u1', {
          phone: '13900000000',
          roleId: 'role1',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('重复添加同一用户抛出 409', async () => {
      membersRepository.findOneBy.mockResolvedValue({ id: 'm2' });
      await expect(
        service.addMember('org1', 'u1', {
          phone: '13900000000',
          roleId: 'role1',
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('updateMember', () => {
    it('更新成员角色或状态', async () => {
      membersRepository.findOne
        .mockResolvedValueOnce({
          id: 'm1',
          role: { permissions: ['member:manage'] },
        })
        .mockResolvedValueOnce({ id: 'm2', organizationId: 'org1' });
      await service.updateMember('org1', 'm2', 'u1', {
        status: OrgMemberStatus.DISABLED,
      });
      expect(membersRepository.update).toHaveBeenCalledWith('m2', {
        status: OrgMemberStatus.DISABLED,
      });
    });

    it('成员不存在抛出 404', async () => {
      membersRepository.findOne
        .mockResolvedValueOnce({
          id: 'm1',
          role: { permissions: ['member:manage'] },
        })
        .mockResolvedValueOnce(null);
      await expect(
        service.updateMember('org1', 'm9', 'u1', {}),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('removeMember', () => {
    it('移除成员', async () => {
      membersRepository.findOne
        .mockResolvedValueOnce({
          id: 'm1',
          role: { permissions: ['member:manage'] },
        })
        .mockResolvedValueOnce({ id: 'm2', organizationId: 'org1' });
      await service.removeMember('org1', 'm2', 'u1');
      expect(membersRepository.delete).toHaveBeenCalledWith('m2');
    });

    it('不能移除自己', async () => {
      membersRepository.findOne
        .mockResolvedValueOnce({
          id: 'm1',
          role: { permissions: ['member:manage'] },
        })
        .mockResolvedValueOnce({ id: 'm1', organizationId: 'org1' });
      await expect(service.removeMember('org1', 'm1', 'u1')).rejects.toThrow(
        '不能移除自己',
      );
    });
  });
});
