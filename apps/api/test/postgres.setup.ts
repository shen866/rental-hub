import { basename } from 'node:path';
import { randomBytes } from 'node:crypto';
import { prepareApartmentRuntime } from '../src/database/apartment-runtime';
import type { Client } from 'pg';
import { AppDataSource } from '../src/database/data-source';
import { templateName, withAdmin } from './test-database';
import { databaseName } from './env.setup';

let created = false;
let runtimeRole: string | undefined;

/** 测试库用独立的短期登录账号，运行进程没有迁移权限。 */
export async function useApartmentRuntime(
  convert?: (
    manager: import('typeorm').EntityManager,
    role: string,
  ) => Promise<void>,
  durationSeconds = 0,
) {
  if (runtimeRole) return;
  // 长稳期间连接池会重建连接，临时账号必须覆盖测试时长和收尾时间。
  if (
    !Number.isInteger(durationSeconds) ||
    durationSeconds < 0 ||
    durationSeconds > 72 * 3600
  )
    throw new Error('测试时长必须在 0 至 72 小时内');
  const lifetimeSeconds = Math.max(3600, durationSeconds + 600);
  const expiresAt = new Date(jest.getRealSystemTime() + lifetimeSeconds * 1000);
  const role = 'rh_test_' + randomBytes(12).toString('hex');
  const password = randomBytes(32).toString('hex');
  const url = new URL(process.env.DATABASE_URL!);
  await AppDataSource.initialize();
  try {
    await AppDataSource.transaction(async (manager) => {
      await manager.query(
        `CREATE ROLE "${role}" LOGIN PASSWORD '${password}' VALID UNTIL '${expiresAt.toISOString()}'`,
      );
      if (convert) await convert(manager, role);
      else await prepareApartmentRuntime(manager, role);
    });
    runtimeRole = role;
  } finally {
    await AppDataSource.destroy();
  }
  url.username = role;
  url.password = password;
  process.env.DATABASE_URL = url.href;
}

async function migrateEmptyDatabase(admin: Client) {
  await admin.query(`CREATE DATABASE "${databaseName}"`);
  created = true;
  await AppDataSource.initialize();
  try {
    await AppDataSource.runMigrations();
  } finally {
    await AppDataSource.destroy();
  }
}

/** 首个文件完成迁移并断开连接后立即复制模板，此时尚未创建运行角色或写入用例数据。 */
async function createDatabase(admin: Client) {
  if (
    basename(expect.getState().testPath ?? '') ===
    'migrations.integration-spec.ts'
  )
    return migrateEmptyDatabase(admin);

  const template = templateName();
  await admin.query('SELECT pg_advisory_lock(hashtextextended($1, 0))', [
    template,
  ]);
  const result = await admin.query(
    'SELECT 1 FROM pg_database WHERE datname = $1',
    [template],
  );
  if (!result.rowCount) {
    await migrateEmptyDatabase(admin);
    await admin.query(
      `CREATE DATABASE "${template}" TEMPLATE "${databaseName}" ALLOW_CONNECTIONS false`,
    );
    return;
  }
  await admin.query(`CREATE DATABASE "${databaseName}" TEMPLATE "${template}"`);
  created = true;
}

beforeAll(() => withAdmin(createDatabase));

afterAll(async () => {
  if (AppDataSource.isInitialized) await AppDataSource.destroy();
  if (!created) return;
  await withAdmin(async (admin) => {
    await admin.query(`DROP DATABASE "${databaseName}"`);
    if (runtimeRole) await admin.query(`DROP ROLE "${runtimeRole}"`);
  });
});

/** 仅用于临时库的 DDL 与离线迁移，应用本身始终使用受限连接。 */
export async function migrationDatabase() {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  return AppDataSource;
}
