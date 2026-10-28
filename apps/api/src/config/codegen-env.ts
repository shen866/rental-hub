/**
 * OpenAPI 代码生成的环境变量兜底（side-effect 模块）。
 *
 * 必须在导入 app.module 之前加载：@nestjs/config 在 ConfigModule.forRoot()
 * 被调用时同步校验环境变量，而 generate-openapi 是 hermetic 的（不连接数据库），
 * 在 CI 的干净 worktree 中没有 .env.local。这里仅为缺失变量补占位值，
 * OpenAPI 文档内容与环境变量取值无关；进程固定按 development 校验，
 * 避免占位值被生产强校验拒绝。
 */
process.env.NODE_ENV = 'development';
process.env.JWT_SECRET ??= 'openapi-codegen-placeholder';
process.env.DATABASE_URL ??= 'postgresql://localhost:5432/openapi_codegen';
