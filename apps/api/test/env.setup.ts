import { resolve } from 'node:path';

/**
 * e2e 环境变量：在任何模块加载前指向独立测试库。
 * dotenv 不会覆盖已存在的 process.env，因此会压过 .env.local 中的 DATABASE_URL。
 * 必须通过 TEST_DATABASE_URL 显式指定 PostgreSQL 测试库连接串。
 */
process.env.NODE_ENV = 'test';

// 环境变量已统一提升到 monorepo 根目录，与 web（Vite）共享同一份 .env.local。
// 测试启动期先显式加载根目录 .env.local，使 TEST_DATABASE_URL 在 globalSetup / 测试用例内可见。
// Node 20.12+ 内置 process.loadEnvFile，不会覆盖已存在的 process.env。
const rootEnvLocal = resolve(__dirname, '../../../.env.local');
try {
  process.loadEnvFile(rootEnvLocal);
} catch {
  // .env.local 不存在或不可读时忽略，依赖系统环境变量
}

const testDbUrl = process.env.TEST_DATABASE_URL;
if (!testDbUrl) {
  throw new Error(
    '环境变量 TEST_DATABASE_URL 未配置。请在项目根目录 .env.local 中设置 PostgreSQL 测试库连接串（参考 .env.example），或通过系统环境变量提供。',
  );
}
process.env.DATABASE_URL = testDbUrl;
process.env.JWT_SECRET = 'e2e-test-secret';
