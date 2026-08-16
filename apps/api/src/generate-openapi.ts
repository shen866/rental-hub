import { NestFactory } from '@nestjs/core';
import { writeFileSync } from 'node:fs';
import { AppModule } from './app.module';
import { applyAppConfig, buildSwaggerDocument } from './app.setup';

/**
 * 生成 OpenAPI JSON 到 apps/api/openapi.json，供 packages/api-client 的 orval 代码生成使用。
 * 需要可连接的 PostgreSQL：AppModule 会初始化 TypeORM 连接。
 * 本文件位于 src 下，经 `nest build` 编译后运行（dist/generate-openapi.js），
 * 以便 @nestjs/swagger 编译插件的 DTO 注解生效。
 */
async function run(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  applyAppConfig(app);
  const document = buildSwaggerDocument(app);
  writeFileSync('openapi.json', `${JSON.stringify(document, null, 2)}\n`);
  await app.close();
  console.log('openapi.json 已生成');
}

void run().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
