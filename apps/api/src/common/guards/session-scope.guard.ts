import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { SESSION_SCOPE, Scope } from '../decorators/session-scope.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import {
  ApartmentSessionService,
  invalidApartment,
} from '../../modules/identity/apartment-session.service';
import { JwtPayload } from './jwt-auth.guard';
import type { BusinessContext } from '../../shared/database/business-context';
import { Role } from '../../modules/identity/entities/role.entity';
import { User } from '../../modules/identity/entities/user.entity';

@Injectable()
export class SessionScopeGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly db: DataSource,
    private readonly sessions: ApartmentSessionService,
  ) {}

  /** 公寓模式只允许显式声明身份范围的接口，拒绝将全局岗位当成公寓权限。 */
  async canActivate(context: ExecutionContext) {
    const targets = [context.getHandler(), context.getClass()];
    const scope = this.reflector.getAllAndOverride<Scope>(
      SESSION_SCOPE,
      targets,
    );
    const request = context.switchToHttp().getRequest<{
      user: User & { claims: JwtPayload };
      claims: JwtPayload;
      business?: BusinessContext;
      scopedPermissions?: string[];
    }>();
    if (process.env.APARTMENT_MODE !== 'true') {
      if (
        scope &&
        scope !== 'legacy' &&
        scope !== 'business' &&
        scope !== 'profile' &&
        scope !== 'model'
      )
        throw new NotFoundException();
      if (request.claims?.scope) throw new UnauthorizedException('请重新登录');
      return true;
    }
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets))
      return true;
    const { claims, user } = request;
    if (scope === 'legacy') throw new ForbiddenException('请从公寓管理办理');
    if (!scope) throw new ForbiddenException('该功能尚未完成公寓隔离');
    if (
      claims.sessionVersion === undefined ||
      !['account', 'apartment'].includes(claims.scope ?? '')
    ) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_SESSION_INVALID',
        message: '请重新登录',
      });
    }
    user.role = null;
    user.roleId = null;
    user.additionalRoles = [];
    if (scope === 'model' && claims.scope === 'account') {
      const grants = await this.db.query<unknown[]>(
        `SELECT 1 FROM platform_grants WHERE "userId"=$1 AND permission IN ('admin','model')`,
        [user.id],
      );
      request.scopedPermissions = grants.length ? ['platform:model'] : [];
    }
    if (scope === 'apartment' || scope === 'business') {
      if (claims.scope !== 'apartment') throw invalidApartment();
      const member = await this.sessions.resolve(this.db.manager, claims);
      user.claims = claims;
      request.scopedPermissions = member.permissions;
      user.role = Object.assign(new Role(), {
        name: member.role,
        permissions: member.permissions,
      });
      if (scope === 'business') {
        request.business = {
          apartmentId: member.apartmentId,
          membershipId: member.membershipId,
          actorId: user.id,
          authorizeAndBind: async (manager) => {
            const current = await this.sessions.lock(
              manager,
              user as import('../../modules/identity').ApartmentActor,
              undefined,
            );
            if (
              member.permissions.some((p) => !current.permissions.includes(p))
            )
              throw new ForbiddenException('权限已变更，请重新进入公寓');
          },
        };
      }
    } else if (claims.scope !== 'account')
      throw new ForbiddenException('请使用账号凭证');
    return true;
  }
}
