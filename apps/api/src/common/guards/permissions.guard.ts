import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { hasPermission } from '../../modules/identity/permissions.constants';
import { AUTHENTICATED_KEY } from '../decorators/authenticated.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { REQUIRE_ANY_PERMISSIONS_KEY } from '../decorators/require-any-permissions.decorator';
import { REQUIRE_PERMISSIONS_KEY } from '../decorators/require-permissions.decorator';

/** 权限守卫：非公开路由必须显式声明访问策略，缺省拒绝。 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) {
      return true;
    }
    if (this.reflector.getAllAndOverride<boolean>(AUTHENTICATED_KEY, targets)) {
      return true;
    }
    const required = this.reflector.getAllAndOverride<string[]>(
      REQUIRE_PERMISSIONS_KEY,
      targets,
    );
    const requiredAny = this.reflector.getAllAndOverride<string[]>(
      REQUIRE_ANY_PERMISSIONS_KEY,
      targets,
    );
    if (required === undefined && requiredAny === undefined) {
      throw new ForbiddenException('路由未声明访问权限');
    }

    const request = context.switchToHttp().getRequest<
      Request & {
        scopedPermissions?: string[];
        user?: { role?: { permissions?: string[] } | null };
      }
    >();
    const granted =
      request.scopedPermissions ?? request.user?.role?.permissions ?? [];
    const allAllowed =
      required === undefined ||
      required.every((permission) => hasPermission(granted, permission));
    const anyAllowed =
      requiredAny === undefined ||
      requiredAny.some((permission) => hasPermission(granted, permission));
    if (!allAllowed || !anyAllowed) {
      throw new ForbiddenException('缺少操作权限');
    }
    return true;
  }
}
