import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionsGuard } from './permissions.guard';

const buildContext = (request: Record<string, unknown>): ExecutionContext =>
  ({
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => request }),
  }) as unknown as ExecutionContext;

describe('PermissionsGuard', () => {
  let guard: PermissionsGuard;
  let reflector: { getAllAndOverride: jest.Mock };

  beforeEach(() => {
    reflector = { getAllAndOverride: jest.fn() };
    guard = new PermissionsGuard(reflector as unknown as Reflector);
  });

  it('无权限要求时放行', () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    expect(guard.canActivate(buildContext({ user: {} }))).toBe(true);
  });

  it('持有所需权限时放行', () => {
    reflector.getAllAndOverride.mockReturnValue(['apartment:manage']);
    expect(
      guard.canActivate(
        buildContext({
          user: { role: { permissions: ['apartment:manage'] } },
        }),
      ),
    ).toBe(true);
  });

  it('通配权限 * 放行任意要求', () => {
    reflector.getAllAndOverride.mockReturnValue(['bill:manage']);
    expect(
      guard.canActivate(
        buildContext({ user: { role: { permissions: ['*'] } } }),
      ),
    ).toBe(true);
  });

  it('缺少权限时抛出 403', () => {
    reflector.getAllAndOverride.mockReturnValue(['apartment:manage']);
    expect(() =>
      guard.canActivate(
        buildContext({
          user: { role: { permissions: ['apartment:view'] } },
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('要求多个权限时需全部满足', () => {
    reflector.getAllAndOverride.mockReturnValue([
      'apartment:view',
      'room:manage',
    ]);
    expect(() =>
      guard.canActivate(
        buildContext({
          user: { role: { permissions: ['apartment:view'] } },
        }),
      ),
    ).toThrow(ForbiddenException);
  });
});
