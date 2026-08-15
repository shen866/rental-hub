import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { applyAppConfig } from './app.setup';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  applyAppConfig(app);

  const corsOrigins = config.get<string[]>('app.corsOrigins') ?? [];
  app.enableCors({ origin: corsOrigins.length > 0 ? corsOrigins : true });

  const swaggerConfig = new DocumentBuilder()
    .setTitle('rental-hub-api 公寓租赁管理 API')
    .setDescription(
      '公寓租赁管理系统 REST 接口文档（组织、公寓、房间、租客、租约、账单、抄表、收款）。' +
        '业务接口需携带 Bearer JWT 与 x-organization-id 请求头；' +
        '成功响应统一包装为 { data: ... }，错误响应为 { statusCode, message }。',
    )
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api-docs', app, document);

  await app.listen(config.get<number>('app.port') ?? 3000);
}
void bootstrap();
