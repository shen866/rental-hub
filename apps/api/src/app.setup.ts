import {
  INestApplication,
  RequestMethod,
  ValidationPipe,
} from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';

/**
 * 基础设施端点：不参与业务版本演进，从 `api/v1` 全局前缀中排除。
 *
 * 健康检查被容器 healthcheck 与部署流水线高频调用，固定路径可避免
 * 版本号升级导致探针失效；限流在控制器层通过 @SkipThrottle() 关闭。
 */
const INFRASTRUCTURE_ROUTES = [
  { path: 'api/health', method: RequestMethod.GET },
  { path: 'api/health/ready', method: RequestMethod.GET },
];

/**
 * 应用全局配置：全局前缀、校验管道、异常过滤器、响应包装拦截器。
 * main.ts 与 e2e 测试共用，保证测试环境与生产行为一致。
 */
export function applyAppConfig(app: INestApplication): void {
  // ADR-003：业务端点统一挂 /api/v1/<身份域>/...（运营端由 controller 加 staff/ 前缀实现，
  // 租客端 tenant/ 前缀于 Phase 1 落地）；/api 前缀保留给基础设施（Swagger 文档、健康检查）。
  app.setGlobalPrefix('api/v1', { exclude: INFRASTRUCTURE_ROUTES });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(new TransformInterceptor());
}

/**
 * 构建 Swagger 文档并挂载 Swagger UI（/api/api-docs）与原始 JSON（/api/api-docs-json）。
 * 挂载路径显式带 /api 基础设施前缀（不带版本号，ADR-003），main.ts 与 generate-openapi 脚本共用。
 */
export function buildSwaggerDocument(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle('rental-hub-api 公寓租赁管理 API（独立部署）')
    .setDescription(
      '公寓租赁管理系统 REST 接口文档（公寓、房间、租客、租约、账单、抄表、收款）。' +
        '业务接口需携带 Bearer JWT 请求头；权限由当前用户的系统角色控制。' +
        '成功响应统一包装为 { data: ... }，错误响应为 { statusCode, message }。',
    )
    .setVersion('2.0（独立部署）')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/api-docs', app, document, {
    jsonDocumentUrl: 'api/api-docs-json',
  });
  return document;
}
