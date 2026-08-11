import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { hasPermission } from '../../modules/organizations/permissions.constants';
import { REQUIRE_PERMISSIONS_KEY } from '../decorators/require-permissions.decorator';

/** 权限守卫：校验 OrgContextGuard 挂载的组织权限是否满足路由要求 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(
      REQUIRE_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required || required.length === 0) return true;

    const request = context
      .switchToHttp()
      .getRequest<Request & { orgPermissions?: string[] }>();
    const granted = request.orgPermissions ?? [];
    const allowed = required.every((permission) =>
      hasPermission(granted, permission),
    );
    if (!allowed) throw new ForbiddenException('缺少操作权限');
    return true;
  }
}
