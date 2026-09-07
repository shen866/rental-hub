import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { User } from '../../modules/identity/entities/user.entity';

/** 从请求中取出当前登录用户（由 JwtAuthGuard 挂载） */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): User => {
    return ctx.switchToHttp().getRequest<{ user: User }>().user;
  },
);
