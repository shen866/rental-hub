import {
  BadRequestException,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { OrganizationsService } from '../../modules/organizations/organizations.service';
import { REQUIRE_PERMISSIONS_KEY } from '../decorators/require-permissions.decorator';
import { REQUIRE_SYSTEM_PERMISSION_KEY } from '../decorators/require-system-permission.decorator';
import { OrgContextGuard } from './org-context.guard';

const buildContext = (request: Record<string, unknown>): ExecutionContext =>
  ({
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => request }),
  }) as unknown as ExecutionContext;

describe('OrgContextGuard', () => {
  let guard: OrgContextGuard;
  let reflector: { getAllAndOverride: jest.Mock };
  let organizationsService: {
    assertActiveMember: jest.Mock;
    assertOrganizationActive: jest.Mock;
  };

  beforeEach(() => {
    reflector = { getAllAndOverride: jest.fn() };
    organizationsService = {
      assertActiveMember: jest.fn(),
      assertOrganizationActive: jest.fn(),
    };
    guard = new OrgContextGuard(
      reflector as unknown as Reflector,
      organizationsService as unknown as OrganizationsService,
    );
  });

  it('无权限要求且无组织头时直接放行', async () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    const request = { headers: {}, user: { id: 'u1' } };
    await expect(guard.canActivate(buildContext(request))).resolves.toBe(true);
    expect(organizationsService.assertActiveMember).not.toHaveBeenCalled();
  });

  it('有权限要求但缺少组织头时抛出 400', async () => {
    reflector.getAllAndOverride.mockImplementation((key: string) =>
      key === REQUIRE_PERMISSIONS_KEY ? ['apartment:view'] : undefined,
    );
    const request = { headers: {}, user: { id: 'u1' } };
    await expect(guard.canActivate(buildContext(request))).rejects.toThrow(
      BadRequestException,
    );
  });

  it('路由声明了系统权限时跳过组织校验', async () => {
    reflector.getAllAndOverride.mockImplementation((key: string) => {
      if (key === REQUIRE_SYSTEM_PERMISSION_KEY) return 'system:user:manage';
      return undefined;
    });
    const request = {
      headers: { 'x-organization-id': 'org1' },
      user: { id: 'u1', systemRole: 'OPERATOR' },
    };
    await expect(guard.canActivate(buildContext(request))).resolves.toBe(true);
    expect(organizationsService.assertActiveMember).not.toHaveBeenCalled();
    expect(
      organizationsService.assertOrganizationActive,
    ).not.toHaveBeenCalled();
  });

  it('校验成员身份并挂载组织上下文', async () => {
    reflector.getAllAndOverride.mockImplementation((key: string) =>
      key === REQUIRE_PERMISSIONS_KEY ? ['apartment:view'] : undefined,
    );
    organizationsService.assertActiveMember.mockResolvedValue({
      id: 'm1',
      role: { permissions: ['apartment:view'] },
    });
    const request = {
      headers: { 'x-organization-id': 'org1' },
      user: { id: 'u1', systemRole: 'USER' },
    };
    await expect(guard.canActivate(buildContext(request))).resolves.toBe(true);
    expect(organizationsService.assertActiveMember).toHaveBeenCalledWith(
      'org1',
      'u1',
    );
    expect(request).toMatchObject({
      organizationId: 'org1',
      orgPermissions: ['apartment:view'],
    });
  });

  it('非组织成员抛出 403', async () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    organizationsService.assertActiveMember.mockRejectedValue(
      new ForbiddenException('不是该组织成员'),
    );
    const request = {
      headers: { 'x-organization-id': 'org1' },
      user: { id: 'u1', systemRole: 'USER' },
    };
    await expect(guard.canActivate(buildContext(request))).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('组织被平台停用时抛出 403', async () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    organizationsService.assertActiveMember.mockResolvedValue({
      id: 'm1',
      role: { permissions: [] },
    });
    organizationsService.assertOrganizationActive.mockRejectedValue(
      new ForbiddenException('组织已被停用'),
    );
    const request = {
      headers: { 'x-organization-id': 'org1' },
      user: { id: 'u1', systemRole: 'USER' },
    };
    await expect(guard.canActivate(buildContext(request))).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('系统管理员跳过成员校验并获得通配权限', async () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    const request = {
      headers: { 'x-organization-id': 'org1' },
      user: { id: 'u1', systemRole: 'ADMIN' },
    };
    await expect(guard.canActivate(buildContext(request))).resolves.toBe(true);
    expect(organizationsService.assertActiveMember).not.toHaveBeenCalled();
    expect(request).toMatchObject({
      organizationId: 'org1',
      orgPermissions: ['*'],
    });
  });
});
