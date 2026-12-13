import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { AuditService } from '../audit';
import { Role } from '../identity/entities/role.entity';
import { User } from '../identity/entities/user.entity';
import { UsersService } from '../identity';
import { AuthService } from './auth.service';

const ownerRole: Role = {
  id: 'role-owner',
  code: 'owner',
  name: '所有者',
  description: null,
  permissions: ['*'],
  system: true,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const mockUser = (overrides: Partial<User> = {}): User =>
  ({
    id: 'u1',
    phone: '19900000000',
    username: '张三',
    passwordHash: 'hash',
    sessionVersion: 2,
    roleId: null,
    role: null,
    ...overrides,
  }) as User;

describe('AuthService', () => {
  let service: AuthService;
  let usersService: {
    findByAccountForAuth: jest.Mock;
    findById: jest.Mock;
    findByIdForAuth: jest.Mock;
    updatePassword: jest.Mock;
  };
  let jwtService: { signAsync: jest.Mock };

  beforeEach(async () => {
    usersService = {
      findByAccountForAuth: jest.fn(),
      findById: jest.fn(),
      findByIdForAuth: jest.fn(),
      updatePassword: jest.fn(),
    };
    jwtService = { signAsync: jest.fn().mockResolvedValue('token') };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: usersService },
        { provide: JwtService, useValue: jwtService },
        { provide: AuditService, useValue: { record: jest.fn() } },
        {
          provide: ConfigService,
          useValue: { get: jest.fn().mockReturnValue(4) },
        },
      ],
    }).compile();
    service = module.get(AuthService);
  });

  describe('login', () => {
    const dto = { account: 'staff', password: 'abc123' };

    it('校验通过返回令牌且不暴露密码散列', async () => {
      const passwordHash = await bcrypt.hash(dto.password, 4);
      usersService.findByAccountForAuth.mockResolvedValue(
        mockUser({ passwordHash }),
      );
      const result = await service.login(dto);
      expect(result.accessToken).toBe('token');
      expect(result.user).not.toHaveProperty('passwordHash');
      expect(jwtService.signAsync).toHaveBeenCalledWith({
        sub: 'u1',
        sessionVersion: 2,
      });
    });

    it('账号不存在抛出 401', async () => {
      usersService.findByAccountForAuth.mockResolvedValue(null);
      await expect(service.login(dto)).rejects.toThrow(UnauthorizedException);
    });

    it('密码错误抛出 401', async () => {
      usersService.findByAccountForAuth.mockResolvedValue(
        mockUser({ passwordHash: 'not-a-valid-hash' }),
      );
      await expect(service.login(dto)).rejects.toThrow(UnauthorizedException);
    });

    it('停用账号即使密码正确也不能登录', async () => {
      const passwordHash = await bcrypt.hash(dto.password, 4);
      usersService.findByAccountForAuth.mockResolvedValue(
        mockUser({ passwordHash, disabledAt: new Date() }),
      );
      await expect(service.login(dto)).rejects.toThrow(UnauthorizedException);
      expect(jwtService.signAsync).not.toHaveBeenCalled();
    });
  });

  describe('getProfile', () => {
    it('返回用户信息且包含 roleId 与 role', async () => {
      usersService.findById.mockResolvedValue(
        mockUser({ roleId: ownerRole.id, role: ownerRole }),
      );
      const profile = await service.getProfile('u1');
      expect(profile).toMatchObject({
        id: 'u1',
        phone: '19900000000',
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
      usersService.findByIdForAuth.mockResolvedValue(
        mockUser({ passwordHash }),
      );
      await service.changePassword('u1', {
        oldPassword: 'old-pass',
        newPassword: 'new-pass',
      });
      expect(usersService.updatePassword).toHaveBeenCalledWith(
        'u1',
        expect.any(String),
        2,
      );
    });

    it('旧密码错误抛出 401', async () => {
      usersService.findByIdForAuth.mockResolvedValue(mockUser());
      await expect(
        service.changePassword('u1', {
          oldPassword: 'wrong',
          newPassword: 'new-pass',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });
});
