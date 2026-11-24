import { resolve } from 'node:path';
import { Client } from 'pg';
import { createDataSource } from '../src/database/data-source';

const DEFAULT_FEE_TYPES = [
  '管理费',
  '卫生费',
  '电梯费',
  '物业费',
  '网络费',
  '其他',
];

/**
 * jest globalSetup：
 * 1. 确保 e2e 独立测试库存在
 * 2. 表结构由 TypeORM 迁移创建（替代旧的 synchronize 自动建表），
 *    使测试天然校验迁移文件正确性（与 src/database/data-source.ts 共用配置）
 */
export default async function globalSetup(): Promise<void> {
  // 环境变量统一在 monorepo 根目录的 .env.local；globalSetup 运行期早于 setupFiles，
  // 需在此显式加载根目录 .env.local，使 TEST_DATABASE_URL 可见。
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
  const url = new URL(testDbUrl);
  const testDb = url.pathname.replace(/^\//, '');
  // 测试会清空表。校验独立库名，同时保证下方 CREATE DATABASE 的标识符安全。
  const appDb = new URL(process.env.DATABASE_URL!).pathname.slice(1);
  if (
    !/^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/.test(testDb) ||
    [appDb, 'postgres', 'template0', 'template1'].includes(testDb)
  ) {
    throw new Error('TEST_DATABASE_URL 必须使用独立的测试库名');
  }
  // 连接同实例的 postgres 默认库来创建测试库
  url.pathname = '/postgres';
  const client = new Client({ connectionString: url.toString() });
  await client.connect();
  try {
    const { rowCount } = await client.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [testDb],
    );
    if (!rowCount) {
      await client.query(`CREATE DATABASE "${testDb}"`);
    }
  } finally {
    await client.end();
  }

  // 用迁移建表（含基线），保证测试库 schema 与实体一致
  const dataSource = createDataSource(testDbUrl);
  await dataSource.initialize();
  try {
    await dataSource.runMigrations();
    // 清空上一轮运行遗留的业务数据：各套件共享同一个测试库，
    // 累积数据会突破分页上限、改变统计断言的前提，使运行结果依赖历史。
    // 保留迁移簿记与初始化标记；角色由应用启动时重新播种，费用字典在下方重建。
    const tables = await dataSource.query(
      `SELECT tablename FROM pg_tables
       WHERE schemaname = 'public' AND tablename NOT IN ('migrations', 'system_state')`,
    );
    if (tables.length) {
      const list = tables.map((row) => `"${row.tablename}"`).join(', ');
      await dataSource.query(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
    }
    for (const name of DEFAULT_FEE_TYPES) {
      await dataSource.query(`INSERT INTO "fee_types" ("name") VALUES ($1)`, [
        name,
      ]);
    }
    // 测试库直接视为已完成初始化，使全部业务 e2e 不受 SystemReadyGuard 的 503 影响；
    // setup 自身的 e2e 用例（setup.e2e-spec.ts）会在用例内显式重置该状态
    await dataSource.query(
      `UPDATE "system_state" SET "initialized" = true WHERE "key" = 'default'`,
    );
  } finally {
    await dataSource.destroy();
  }
}
