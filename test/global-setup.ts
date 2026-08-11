import { Client } from 'pg';

const TEST_URL =
  process.env.TEST_DATABASE_URL ??
  'postgres://postgres:postgres@localhost:5432/t_harness_test';

/** jest globalSetup：确保 e2e 独立测试库存在（表结构由 TypeORM synchronize 自动创建） */
export default async function globalSetup(): Promise<void> {
  const url = new URL(TEST_URL);
  const testDb = url.pathname.replace(/^\//, '');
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
}
