import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Apartment } from '../apartments/entities/apartment.entity';
import { Bill } from '../bills/entities/bill.entity';
import { Lease } from '../leases/entities/lease.entity';
import { OrgMember } from '../organizations/entities/org-member.entity';
import { Organization } from '../organizations/entities/organization.entity';
import { RolesService } from '../organizations/roles.service';
import { UsersService } from '../users/users.service';
import { AdminOrganizationsService } from './admin-organizations.service';
import { Plan } from './entities/plan.entity';

describe('AdminOrganizationsService', () => {
  let service: AdminOrganizationsService;
  let orgsRepository: {
    find: jest.Mock;
    findOne: jest.Mock;
    findOneBy: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
  };
  let membersRepository: {
    save: jest.Mock;
    create: jest.Mock;
    count: jest.Mock;
  };
  let plansRepository: { findOneBy: jest.Mock };
  let usersService: { findByPhone: jest.Mock; createUser: jest.Mock };
  let rolesService: { findByCode: jest.Mock };

  beforeEach(async () => {
    orgsRepository = {
      find: jest.fn(),
      findOne: jest.fn(),
      findOneBy: jest.fn(),
      create: jest.fn((data) => data),
      save: jest.fn((data) => Promise.resolve({ id: 'org1', ...data })),
      update: jest.fn(),
    };
    membersRepository = {
      save: jest.fn((data) => Promise.resolve(data)),
      create: jest.fn((data) => data),
      count: jest.fn(),
    };
    plansRepository = { findOneBy: jest.fn() };
    usersService = {
      findByPhone: jest.fn(),
      createUser: jest.fn((data) => Promise.resolve({ id: 'u1', ...data })),
    };
    rolesService = {
      findByCode: jest.fn().mockResolvedValue({ id: 'role-owner' }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AdminOrganizationsService,
        { provide: getRepositoryToken(Organization), useValue: orgsRepository },
        { provide: getRepositoryToken(OrgMember), useValue: membersRepository },
        { provide: getRepositoryToken(Apartment), useValue: {} },
        { provide: getRepositoryToken(Lease), useValue: {} },
        { provide: getRepositoryToken(Bill), useValue: {} },
        { provide: getRepositoryToken(Plan), useValue: plansRepository },
        { provide: UsersService, useValue: usersService },
        { provide: RolesService, useValue: rolesService },
        {
          provide: ConfigService,
          useValue: { get: jest.fn().mockReturnValue(10) },
        },
      ],
    }).compile();
    service = module.get(AdminOrganizationsService);
  });

  describe('createOrganization', () => {
    it('owner 已注册时直接建组织并绑定 owner 角色', async () => {
      usersService.findByPhone.mockResolvedValue({ id: 'u-existing' });
      const organization = await service.createOrganization({
        name: '测试组织',
        ownerPhone: '13900000000',
      });
      expect(usersService.createUser).not.toHaveBeenCalled();
      expect(membersRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: 'org1',
          userId: 'u-existing',
          roleId: 'role-owner',
        }),
      );
      expect(organization.id).toBe('org1');
    });

    it('owner 未注册时自动开户', async () => {
      usersService.findByPhone.mockResolvedValue(null);
      await service.createOrganization({
        name: '测试组织',
        ownerPhone: '13900000000',
        ownerUsername: '张三',
      });
      expect(usersService.createUser).toHaveBeenCalledWith(
        expect.objectContaining({
          phone: '13900000000',
          username: '张三',
          passwordHash: expect.any(String),
        }),
      );
    });

    it('指定的套餐不存在时抛出 404', async () => {
      plansRepository.findOneBy.mockResolvedValue(null);
      await expect(
        service.createOrganization({
          name: '测试组织',
          ownerPhone: '13900000000',
          planId: 'p-missing',
        }),
      ).rejects.toThrow(NotFoundException);
      expect(orgsRepository.save).not.toHaveBeenCalled();
    });
  });

  describe('updateOrganization', () => {
    it('组织不存在时抛出 404', async () => {
      orgsRepository.findOneBy.mockResolvedValue(null);
      await expect(
        service.updateOrganization('org-missing', { name: 'x' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('更新状态与套餐（planId 为 null 时取消订阅）', async () => {
      orgsRepository.findOneBy.mockResolvedValue({ id: 'org1' });
      await service.updateOrganization('org1', {
        status: 'SUSPENDED' as never,
        planId: null,
      });
      expect(orgsRepository.update).toHaveBeenCalledWith('org1', {
        status: 'SUSPENDED',
        planId: null,
      });
    });
  });

  describe('getOrganizationDetail', () => {
    it('组织不存在时抛出 404', async () => {
      orgsRepository.findOne.mockResolvedValue(null);
      await expect(
        service.getOrganizationDetail('org-missing'),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
