/**
 * e2e 环境变量：在任何模块加载前指向独立测试库。
 * dotenv 不会覆盖已存在的 process.env，因此会压过 .env.local 中的 DATABASE_URL。
 * 可通过 TEST_DATABASE_URL 指定其他 PostgreSQL 实例/库名。
 */
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgres://postgres:postgres@localhost:5432/t_harness_test';
process.env.JWT_SECRET = 'e2e-test-secret';
