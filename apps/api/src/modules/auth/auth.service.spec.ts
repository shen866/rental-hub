import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { Role } from '../identity/entities/role.entity';
import { User } from '../identity/entities/user.entity';
import { UsersService } from '../identity/users.service';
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
    phone: '19900000000',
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
    updatePassword: jest.Mock;
  };
  let jwtService: { signAsync: jest.Mock };

  beforeEach(async () => {
    usersService = {
      findByPhone: jest.fn(),
      findById: jest.fn(),
      updatePassword: jest.fn(),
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

  describe('login', () => {
    const dto = { phone: '19900000000', password: 'abc123' };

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
});
