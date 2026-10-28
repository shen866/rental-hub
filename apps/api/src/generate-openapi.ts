import { writeFileSync } from 'node:fs';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
// 须最先加载：在 AppModule 的 ConfigModule.forRoot 同步校验环境变量之前补占位值
import './config/codegen-env';
import { AppModule } from './app.module';
import { applyAppConfig, buildSwaggerDocument } from './app.setup';

/**
 * 代码生成专用的惰性 DataSource 桩：不建立任何真实连接。
 *
 * Swagger 文档生成只需实例化完整依赖图（各 TypeOrmModule.forFeature 仓库工厂
 * 会读取 dataSource.entityMetadatas 并调用 getRepository），不会执行业务逻辑，
 * 也不触发 onApplicationBootstrap 钩子，因此桩方法不会被真正调用。
 */
function createCodegenDataSourceStub(): DataSource {
  const repositoryStub = {};
  return {
    options: { type: 'postgres' },
    entityMetadatas: [],
    getRepository: () => repositoryStub,
    getTreeRepository: () => repositoryStub,
    manager: {},
    destroy: () => Promise.resolve(),
  } as unknown as DataSource;
}

/**
 * 生成 OpenAPI JSON 到 apps/api/openapi.json，供 packages/api-client 的 orval 代码生成使用。
 * 本文件位于 src 下，经 `nest build` 编译后运行（dist/generate-openapi.js），
 * 以便 @nestjs/swagger 编译插件的 DTO 注解生效。
 */
async function run(): Promise<void> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(DataSource)
    .useValue(createCodegenDataSourceStub())
    .compile();
  const app = moduleRef.createNestApplication();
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
