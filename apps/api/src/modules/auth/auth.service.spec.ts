import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { Role } from '../roles/entities/role.entity';
import { User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';

const ownerRole: Role = {
  id: 'role-owner',
  code: 'owner',
  name: '所有者',
  description: null,
  permissions: ['*'],
  system: true,
  isTemplate: false,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const mockUser = (overrides: Partial<User> = {}): User =>
  ({
    id: 'u1',
    phone: '13800000000',
    username: '张三',
    passwordHash: 'hash',
    roleId: null,
    role: null,
    ...overrides,
  }) as User;

describe('AuthService', () => {
  let service: AuthService;
  let usersService: {
    findByPhone: jest.Mock;
    findById: jest.Mock;
    createUser: jest.Mock;
    updatePassword: jest.Mock;
    promoteIfFirstUser: jest.Mock;
  };
  let jwtService: { signAsync: jest.Mock };

  beforeEach(async () => {
    usersService = {
      findByPhone: jest.fn(),
      findById: jest.fn(),
      createUser: jest.fn(),
      updatePassword: jest.fn(),
      promoteIfFirstUser: jest.fn().mockResolvedValue(undefined),
    };
    jwtService = { signAsync: jest.fn().mockResolvedValue('token') };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: usersService },
        { provide: JwtService, useValue: jwtService },
        {
          provide: ConfigService,
          useValue: { get: jest.fn().mockReturnValue(4) },
        },
      ],
    }).compile();
    service = module.get(AuthService);
  });

  describe('register', () => {
    const dto = { phone: '13800000000', username: '张三', password: 'abc123' };

    it('注册成功返回用户与令牌，密码不落明文', async () => {
      usersService.findByPhone.mockResolvedValue(null);
      usersService.createUser.mockImplementation((data) =>
        Promise.resolve(mockUser(data as Partial<User>)),
      );
      const result = await service.register(dto);
      expect(usersService.createUser).toHaveBeenCalledWith(
        expect.objectContaining({
          phone: dto.phone,
          passwordHash: expect.not.stringContaining(dto.password),
        }),
      );
      expect(result.accessToken).toBe('token');
      expect(result.user).not.toHaveProperty('passwordHash');
      expect(result.user.phone).toBe(dto.phone);
    });

    it('手机号已注册时抛出 409', async () => {
      usersService.findByPhone.mockResolvedValue(mockUser());
      await expect(service.register(dto)).rejects.toThrow(ConflictException);
    });

    it('场景一：首位注册用户——调用 promoteIfFirstUser 并返回 owner 角色', async () => {
      usersService.findByPhone.mockResolvedValue(null);
      usersService.createUser.mockResolvedValue(mockUser({ id: 'u1' }));
      // 注册后重新加载的 user 带 owner 角色
      usersService.findById.mockResolvedValue(
        mockUser({ id: 'u1', roleId: ownerRole.id, role: ownerRole }),
      );

      const result = await service.register(dto);

      expect(usersService.promoteIfFirstUser).toHaveBeenCalledWith('u1');
      expect(result.user.role?.code).toBe('owner');
    });

    it('场景二：后续注册用户——仍调用 promoteIfFirstUser，但返回非 owner 角色', async () => {
      usersService.findByPhone.mockResolvedValue(null);
      usersService.createUser.mockResolvedValue(mockUser({ id: 'u2' }));
      // 第二个用户重新加载后无角色（普通成员）
      usersService.findById.mockResolvedValue(
        mockUser({ id: 'u2', roleId: null, role: null }),
      );

      const result = await service.register({ ...dto, phone: '13900000000' });

      // promoteIfFirstUser 一定被调用，由 UsersService 内部判定是否真的提升
      expect(usersService.promoteIfFirstUser).toHaveBeenCalledWith('u2');
      // 第二个用户角色不是 owner
      expect(result.user.role).toBeNull();
    });
  });

  describe('login', () => {
    const dto = { phone: '13800000000', password: 'abc123' };

    it('校验通过返回令牌', async () => {
      const passwordHash = await bcrypt.hash(dto.password, 4);
      usersService.findByPhone.mockResolvedValue(mockUser({ passwordHash }));
      const result = await service.login(dto);
      expect(result.accessToken).toBe('token');
      expect(jwtService.signAsync).toHaveBeenCalledWith({ sub: 'u1' });
    });

    it('手机号不存在抛出 401', async () => {
      usersService.findByPhone.mockResolvedValue(null);
      await expect(service.login(dto)).rejects.toThrow(UnauthorizedException);
    });

    it('密码错误抛出 401', async () => {
      usersService.findByPhone.mockResolvedValue(
        mockUser({ passwordHash: 'not-a-valid-hash' }),
      );
      await expect(service.login(dto)).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('getProfile', () => {
    it('返回用户信息且包含 roleId 与 role', async () => {
      usersService.findById.mockResolvedValue(
        mockUser({ roleId: ownerRole.id, role: ownerRole }),
      );
      const profile = await service.getProfile('u1');
      expect(profile).toEqual({
        id: 'u1',
        phone: '13800000000',
        username: '张三',
        roleId: ownerRole.id,
        role: ownerRole,
      });
    });

    it('用户不存在抛出 401', async () => {
      usersService.findById.mockResolvedValue(null);
      await expect(service.getProfile('x')).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('changePassword', () => {
    it('旧密码正确时更新密码并刷新修改时间', async () => {
      const passwordHash = await bcrypt.hash('old-pass', 4);
      usersService.findById.mockResolvedValue(mockUser({ passwordHash }));
      await service.changePassword('u1', {
        oldPassword: 'old-pass',
        newPassword: 'new-pass',
      });
      expect(usersService.updatePassword).toHaveBeenCalledWith(
        'u1',
        expect.any(String),
      );
    });

    it('旧密码错误抛出 401', async () => {
      usersService.findById.mockResolvedValue(mockUser());
      await expect(
        service.changePassword('u1', {
          oldPassword: 'wrong',
          newPassword: 'new-pass',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('场景三：权限切换——首注册与后续注册权限差异', () => {
    it('首位注册用户被提升为 owner，第二位保持普通成员', async () => {
      // 模拟首位用户注册流程
      usersService.findByPhone.mockResolvedValueOnce(null);
      usersService.createUser.mockResolvedValueOnce(mockUser({ id: 'u1' }));
      usersService.findById.mockResolvedValueOnce(
        mockUser({ id: 'u1', roleId: ownerRole.id, role: ownerRole }),
      );

      const firstResult = await service.register({
        phone: '13800000000',
        username: '张三',
        password: 'abc123',
      });
      expect(firstResult.user.role?.code).toBe('owner');

      // 模拟第二位用户注册流程
      usersService.findByPhone.mockResolvedValueOnce(null);
      usersService.createUser.mockResolvedValueOnce(mockUser({ id: 'u2' }));
      usersService.findById.mockResolvedValueOnce(
        mockUser({ id: 'u2', roleId: null, role: null }),
      );

      const secondResult = await service.register({
        phone: '13900000000',
        username: '李四',
        password: 'xyz789',
      });
      expect(secondResult.user.role).toBeNull();

      // 两位注册都触发了 promoteIfFirstUser 判定
      expect(usersService.promoteIfFirstUser).toHaveBeenCalledTimes(2);
    });
  });
});
