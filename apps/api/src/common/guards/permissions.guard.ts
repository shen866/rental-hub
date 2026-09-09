import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { hasPermission } from '../../modules/identity/permissions.constants';
import { REQUIRE_PERMISSIONS_KEY } from '../decorators/require-permissions.decorator';

/** 权限守卫：直接从当前用户关联的角色中获取权限，校验路由要求 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  /** 未声明 @RequirePermissions 的路由放行；声明了则要求用户角色权限逐项覆盖 */
  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(
      REQUIRE_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required || required.length === 0) return true;

    const request = context.switchToHttp().getRequest<
      Request & {
        user?: { role?: { permissions?: string[] } | null };
      }
    >();
    const granted = request.user?.role?.permissions ?? [];
    const allowed = required.every((permission) =>
      hasPermission(granted, permission),
    );
    if (!allowed) throw new ForbiddenException('缺少操作权限');
    return true;
  }
}
