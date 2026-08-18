import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { SystemRole, User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { AdminUsersService } from './admin-users.service';

describe('AdminUsersService', () => {
  let service: AdminUsersService;
  let usersService: {
    listUsers: jest.Mock;
    findById: jest.Mock;
    updateSystemRole: jest.Mock;
  };

  beforeEach(async () => {
    usersService = {
      listUsers: jest.fn(),
      findById: jest.fn(),
      updateSystemRole: jest.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AdminUsersService,
        { provide: UsersService, useValue: usersService },
      ],
    }).compile();
    service = module.get(AdminUsersService);
  });

  describe('setSystemRole', () => {
    const actor = { id: 'admin-1', systemRole: SystemRole.ADMIN } as User;

    it('设置其他用户的系统角色', async () => {
      usersService.findById.mockResolvedValue({ id: 'u1' });
      await service.setSystemRole(actor, 'u1', SystemRole.OPERATOR);
      expect(usersService.updateSystemRole).toHaveBeenCalledWith(
        'u1',
        SystemRole.OPERATOR,
      );
    });

    it('用户不存在时抛出 404', async () => {
      usersService.findById.mockResolvedValue(null);
      await expect(
        service.setSystemRole(actor, 'u1', SystemRole.OPERATOR),
      ).rejects.toThrow(NotFoundException);
    });

    it('不能取消自己的系统管理员角色', async () => {
      usersService.findById.mockResolvedValue({ id: 'admin-1' });
      await expect(
        service.setSystemRole(actor, 'admin-1', SystemRole.USER),
      ).rejects.toThrow(BadRequestException);
      expect(usersService.updateSystemRole).not.toHaveBeenCalled();
    });

    it('管理员可以保持自己的 ADMIN 角色', async () => {
      usersService.findById.mockResolvedValue({ id: 'admin-1' });
      await service.setSystemRole(actor, 'admin-1', SystemRole.ADMIN);
      expect(usersService.updateSystemRole).toHaveBeenCalledWith(
        'admin-1',
        SystemRole.ADMIN,
      );
    });
  });
});
