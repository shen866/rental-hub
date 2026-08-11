import { createParamDecorator, ExecutionContext } from '@nestjs/common';

/** 从请求中取出当前组织 ID（由 OrgContextGuard 挂载） */
export const OrgId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    return ctx.switchToHttp().getRequest<{ organizationId: string }>()
      .organizationId;
  },
);
