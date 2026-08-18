import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { OrganizationsService } from '../../modules/organizations/organizations.service';
import { SystemRole, User } from '../../modules/users/entities/user.entity';
import { REQUIRE_PERMISSIONS_KEY } from '../decorators/require-permissions.decorator';
import { REQUIRE_SYSTEM_PERMISSION_KEY } from '../decorators/require-system-permission.decorator';

/** 组织上下文守卫：解析 x-organization-id，校验成员身份并挂载组织权限 */
@Injectable()
export class OrgContextGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly organizationsService: OrganizationsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<
      Request & {
        user?: User;
        organizationId?: string;
        orgPermissions?: string[];
      }
    >();
    const required = this.reflector.getAllAndOverride<string[]>(
      REQUIRE_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    // 路由声明了系统权限（admin 后台），无需组织上下文
    const systemPermission = this.reflector.getAllAndOverride<string>(
      REQUIRE_SYSTEM_PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (systemPermission) return true;

    const organizationId = request.headers['x-organization-id'] as
      string | undefined;

    if (!organizationId) {
      if (required && required.length > 0) {
        throw new BadRequestException('缺少组织上下文（x-organization-id）');
      }
      return true;
    }

    const user = request.user;
    if (!user) return true;

    if (user.systemRole === SystemRole.ADMIN) {
      request.organizationId = organizationId;
      request.orgPermissions = ['*'];
      return true;
    }

    const member = await this.organizationsService.assertActiveMember(
      organizationId,
      user.id,
    );
    await this.organizationsService.assertOrganizationActive(organizationId);
    request.organizationId = organizationId;
    request.orgPermissions = member.role?.permissions ?? [];
    return true;
  }
}
