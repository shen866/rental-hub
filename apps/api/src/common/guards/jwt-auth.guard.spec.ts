import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../../modules/identity/users.service';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { JwtAuthGuard } from './jwt-auth.guard';

const buildContext = (headers: Record<string, string>): ExecutionContext => {
  const request = { headers } as Record<string, unknown>;
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
};

describe('JwtAuthGuard', () => {
  let guard: JwtAuthGuard;
  let reflector: { getAllAndOverride: jest.Mock };
  let jwtService: { verifyAsync: jest.Mock };
  let usersService: { findById: jest.Mock };

  beforeEach(() => {
    reflector = { getAllAndOverride: jest.fn() };
    jwtService = { verifyAsync: jest.fn() };
    usersService = { findById: jest.fn() };
    guard = new JwtAuthGuard(
      reflector as unknown as Reflector,
      jwtService as unknown as JwtService,
      usersService as unknown as UsersService,
    );
  });

  it('公开路由直接放行', async () => {
    reflector.getAllAndOverride.mockReturnValue(true);
    await expect(guard.canActivate(buildContext({}))).resolves.toBe(true);
    expect(reflector.getAllAndOverride).toHaveBeenCalledWith(IS_PUBLIC_KEY, [
      expect.anything(),
      expect.anything(),
    ]);
  });

  it('缺少 Authorization 头抛出 401', async () => {
    reflector.getAllAndOverride.mockReturnValue(false);
    await expect(guard.canActivate(buildContext({}))).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('非法令牌抛出 401', async () => {
    reflector.getAllAndOverride.mockReturnValue(false);
    jwtService.verifyAsync.mockRejectedValue(new Error('invalid'));
    await expect(
      guard.canActivate(buildContext({ authorization: 'Bearer bad' })),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('令牌有效时将用户挂载到请求', async () => {
    reflector.getAllAndOverride.mockReturnValue(false);
    jwtService.verifyAsync.mockResolvedValue({
      sub: 'u1',
      sessionVersion: 0,
      loginId: 'current',
      scope: 'account',
    });
    usersService.findById.mockResolvedValue({
      id: 'u1',
      sessionVersion: 0,
      loginId: 'current',
    });
    const context = buildContext({ authorization: 'Bearer good' });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    const request = context.switchToHttp().getRequest();
    expect(request.user).toEqual({
      id: 'u1',
      sessionVersion: 0,
      loginId: 'current',
    });
  });

  it('用户不存在抛出 401', async () => {
    reflector.getAllAndOverride.mockReturnValue(false);
    jwtService.verifyAsync.mockResolvedValue({
      sub: 'u1',
      sessionVersion: 0,
      loginId: 'current',
      scope: 'account',
    });
    usersService.findById.mockResolvedValue(null);
    await expect(
      guard.canActivate(buildContext({ authorization: 'Bearer good' })),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('密码修改前签发的令牌抛出 401', async () => {
    reflector.getAllAndOverride.mockReturnValue(false);
    jwtService.verifyAsync.mockResolvedValue({ sub: 'u1', iat: 100 });
    usersService.findById.mockResolvedValue({
      id: 'u1',
      sessionVersion: 0,
      loginId: 'current',
      passwordChangedAt: new Date(200 * 1000),
    });
    await expect(
      guard.canActivate(buildContext({ authorization: 'Bearer good' })),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('账号停用后既有令牌立即失效', async () => {
    reflector.getAllAndOverride.mockReturnValue(false);
    jwtService.verifyAsync.mockResolvedValue({
      sub: 'u1',
      sessionVersion: 0,
      loginId: 'current',
      scope: 'account',
    });
    usersService.findById.mockResolvedValue({
      id: 'u1',
      disabledAt: new Date(),
    });
    await expect(
      guard.canActivate(buildContext({ authorization: 'Bearer good' })),
    ).rejects.toThrow('账号已停用');
  });
});
