import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SystemRole, User } from '../../modules/users/entities/user.entity';
import { SystemPermissionGuard } from './system-permission.guard';

const buildContext = (user?: Partial<User>): ExecutionContext =>
  ({
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  }) as unknown as ExecutionContext;

describe('SystemPermissionGuard', () => {
  let guard: SystemPermissionGuard;
  let reflector: { getAllAndOverride: jest.Mock };

  beforeEach(() => {
    reflector = { getAllAndOverride: jest.fn() };
    guard = new SystemPermissionGuard(reflector as unknown as Reflector);
  });

  it('路由未声明系统权限时直接放行', () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    expect(guard.canActivate(buildContext())).toBe(true);
  });

  it('ADMIN 用户放行', () => {
    reflector.getAllAndOverride.mockReturnValue('system:org:view');
    expect(
      guard.canActivate(buildContext({ systemRole: SystemRole.ADMIN })),
    ).toBe(true);
  });

  it('OPERATOR 访问其权限内的路由放行', () => {
    reflector.getAllAndOverride.mockReturnValue('system:org:manage');
    expect(
      guard.canActivate(buildContext({ systemRole: SystemRole.OPERATOR })),
    ).toBe(true);
  });

  it('OPERATOR 访问权限外路由抛出 403', () => {
    reflector.getAllAndOverride.mockReturnValue('system:user:manage');
    expect(() =>
      guard.canActivate(buildContext({ systemRole: SystemRole.OPERATOR })),
    ).toThrow(ForbiddenException);
  });

  it('普通用户与未登录用户抛出 403', () => {
    reflector.getAllAndOverride.mockReturnValue('system:org:view');
    expect(() =>
      guard.canActivate(buildContext({ systemRole: SystemRole.USER })),
    ).toThrow(ForbiddenException);
    expect(() => guard.canActivate(buildContext(undefined))).toThrow(
      ForbiddenException,
    );
  });
});
