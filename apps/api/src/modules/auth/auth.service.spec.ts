import { DataSource } from 'typeorm';
import { SmsGatewayService } from '../sms';
import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { AuditService } from '../audit';
import { User } from '../identity/entities/user.entity';
import { UsersService } from '../identity';
import { AuthService } from './auth.service';

const ownerRole = { name: '所有者', permissions: ['*'] };
const mockUser = (overrides: Partial<User> = {}): User =>
  ({
    id: 'u1',
    phone: '19900000000',
    username: '张三',
    passwordHash: 'hash',
    sessionVersion: 2,

    role: null,
    ...overrides,
  }) as User;

describe('AuthService', () => {
  let service: AuthService;
  let usersService: {
    findByAccountForAuth: jest.Mock;
    findById: jest.Mock;
    findByIdForAuth: jest.Mock;
    replaceLogin: jest.Mock;
    updatePassword: jest.Mock;
  };
  let jwtService: { signAsync: jest.Mock };

  beforeEach(async () => {
    usersService = {
      findByAccountForAuth: jest.fn(),
      findById: jest.fn(),
      findByIdForAuth: jest.fn(),
      replaceLogin: jest.fn(),
      updatePassword: jest.fn(),
    };
    jwtService = { signAsync: jest.fn().mockResolvedValue('token') };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        {
          provide: SmsGatewayService,
          useValue: { enabled: () => Promise.resolve(false) },
        },
        AuthService,
        {
          provide: DataSource,
          useValue: {
            transaction: (run: (manager: object) => unknown) => run({}),
          },
        },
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
        loginId: expect.any(String),
        scope: 'account',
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
    it('返回用户信息且不包含全局岗位', async () => {
      usersService.findById.mockResolvedValue(mockUser({ role: ownerRole }));
      const profile = await service.getProfile('u1');
      expect(profile).toMatchObject({
        id: 'u1',
        phone: '19900000000',
        username: '张三',
      });
      expect(profile).not.toHaveProperty('role');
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
