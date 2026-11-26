import { effectivePermissions } from '../../modules/identity/permissions.constants';
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { User } from '../../modules/identity/entities/user.entity';
import { UsersService } from '../../modules/identity/users.service';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

interface JwtPayload {
  sub: string;
  iat?: number;
}

/** 全局登录守卫：校验 Bearer JWT，将用户挂载到请求；@Public() 路由跳过 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly usersService: UsersService,
  ) {}

  /**
   * 守卫主流程：@Public 放行 → 解析 Bearer 令牌 → 校验签名 → 校验用户存在 →
   * 校验令牌签发时间早于最后一次改密（改密后旧令牌失效）→ 挂载用户。
   */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: User }>();
    const token = this.extractToken(request);
    if (!token) throw new UnauthorizedException('未登录');

    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(token);
    } catch {
      throw new UnauthorizedException('登录已失效');
    }

    const user = await this.usersService.findById(payload.sub);
    if (!user) throw new UnauthorizedException('账号不存在');
    if (user.disabledAt) throw new UnauthorizedException('账号已停用');

    if (
      user.passwordChangedAt &&
      payload.iat &&
      payload.iat * 1000 < user.passwordChangedAt.getTime()
    ) {
      throw new UnauthorizedException('密码已修改，请重新登录');
    }

    if (user.role) user.role.permissions = effectivePermissions(user.role);
    request.user = user;
    return true;
  }

  /** 从 Authorization 头解析 Bearer 令牌 */
  private extractToken(request: Request): string | null {
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' && token ? token : null;
  }
}
