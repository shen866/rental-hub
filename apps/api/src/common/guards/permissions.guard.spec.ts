import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AUTHENTICATED_KEY } from '../decorators/authenticated.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { REQUIRE_ANY_PERMISSIONS_KEY } from '../decorators/require-any-permissions.decorator';
import { REQUIRE_PERMISSIONS_KEY } from '../decorators/require-permissions.decorator';
import { PermissionsGuard } from './permissions.guard';

const buildContext = (request: Record<string, unknown>): ExecutionContext =>
  ({
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => request }),
  }) as unknown as ExecutionContext;

describe('PermissionsGuard', () => {
  let guard: PermissionsGuard;
  let metadata: Record<string, unknown>;
  let reflector: { getAllAndOverride: jest.Mock };

  beforeEach(() => {
    metadata = {};
    reflector = {
      getAllAndOverride: jest.fn((key: string) => metadata[key]),
    };
    guard = new PermissionsGuard(reflector as unknown as Reflector);
  });

  it('公开路由无需角色权限', () => {
    metadata[IS_PUBLIC_KEY] = true;
    expect(guard.canActivate(buildContext({}))).toBe(true);
  });

  it('仅登录路由接受有效用户', () => {
    metadata[AUTHENTICATED_KEY] = true;
    expect(guard.canActivate(buildContext({ user: {} }))).toBe(true);
  });

  it('非公开路由未声明访问策略时默认拒绝', () => {
    expect(() => guard.canActivate(buildContext({ user: {} }))).toThrow(
      ForbiddenException,
    );
  });

  it('持有所需权限时放行', () => {
    metadata[REQUIRE_PERMISSIONS_KEY] = ['apartment:manage'];
    expect(
      guard.canActivate(
        buildContext({
          user: { role: { permissions: ['apartment:manage'] } },
        }),
      ),
    ).toBe(true);
  });

  it('通配权限 * 放行任意要求', () => {
    metadata[REQUIRE_PERMISSIONS_KEY] = ['bill:manage'];
    expect(
      guard.canActivate(
        buildContext({ user: { role: { permissions: ['*'] } } }),
      ),
    ).toBe(true);
  });

  it('缺少权限时抛出 403', () => {
    metadata[REQUIRE_PERMISSIONS_KEY] = ['apartment:manage'];
    expect(() =>
      guard.canActivate(
        buildContext({
          user: { role: { permissions: ['apartment:view'] } },
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('RequirePermissions 要求全部满足', () => {
    metadata[REQUIRE_PERMISSIONS_KEY] = ['apartment:view', 'room:manage'];
    expect(() =>
      guard.canActivate(
        buildContext({
          user: { role: { permissions: ['apartment:view'] } },
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('RequireAny 满足任意一项即可', () => {
    metadata[REQUIRE_ANY_PERMISSIONS_KEY] = ['user:manage', 'role:manage'];
    expect(
      guard.canActivate(
        buildContext({ user: { role: { permissions: ['role:manage'] } } }),
      ),
    ).toBe(true);
  });
});
