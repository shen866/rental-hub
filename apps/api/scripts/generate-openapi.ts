import { NestFactory } from '@nestjs/core';
import { writeFileSync } from 'node:fs';
import { AppModule } from '../src/app.module';
import { applyAppConfig, buildSwaggerDocument } from '../src/app.setup';

/**
 * 生成 OpenAPI JSON 到 apps/api/openapi.json，供 packages/api-client 的 orval 代码生成使用。
 * 需要可连接的 PostgreSQL：AppModule 会初始化 TypeORM 连接。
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
