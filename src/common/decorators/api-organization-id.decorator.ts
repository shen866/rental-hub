import { applyDecorators } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader } from '@nestjs/swagger';

/** Swagger 组合标注：需要 Bearer 登录 + x-organization-id 组织上下文请求头 */
export function ApiOrganizationId() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiHeader({
      name: 'x-organization-id',
      required: true,
      description: '当前组织 ID',
    }),
  );
}
