import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { User } from '../../modules/users/entities/user.entity';
import { REQUIRE_SYSTEM_PERMISSION_KEY } from '../decorators/require-system-permission.decorator';
import { hasSystemPermission } from '../system-permissions';

/** 系统权限守卫：校验当前用户的系统角色是否满足路由声明的系统权限 */
@Injectable()
export class SystemPermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string>(
      REQUIRE_SYSTEM_PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required) return true;

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: User }>();
    if (!hasSystemPermission(request.user?.systemRole, required)) {
      throw new ForbiddenException('缺少系统权限');
    }
    return true;
  }
}
