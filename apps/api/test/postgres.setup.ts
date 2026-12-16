import { randomBytes } from 'node:crypto';
import { prepareApartmentRuntime } from '../src/database/apartment-runtime';
import { Client } from 'pg';
import { AppDataSource } from '../src/database/data-source';
import { adminUrl, databaseName } from './env.setup';

let created = false;
let runtimeRole: string | undefined;

/** 测试库用独立的短期登录账号，运行进程没有迁移权限。 */
export async function useApartmentRuntime(
  convert?: (
    manager: import('typeorm').EntityManager,
    role: string,
  ) => Promise<void>,
) {
  if (runtimeRole) return;
  const role = 'rh_test_' + randomBytes(12).toString('hex');
  const password = randomBytes(32).toString('hex');
  const url = new URL(process.env.DATABASE_URL!);
  await AppDataSource.initialize();
  try {
    await AppDataSource.transaction(async (manager) => {
      await manager.query(
        `CREATE ROLE "${role}" LOGIN PASSWORD '${password}' VALID UNTIL '${new Date(jest.getRealSystemTime() + 3600000).toISOString()}'`,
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

/** 建库和删库都通过维护库连接执行，操作后立即释放连接。 */
async function runAdminQuery(sql: string) {
  const client = new Client({ connectionString: adminUrl });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

/** 在每个文件的空库中执行生产迁移。 */
beforeAll(async () => {
  await runAdminQuery(`CREATE DATABASE "${databaseName}"`);
  created = true;
  await AppDataSource.initialize();
  try {
    await AppDataSource.runMigrations();
  } finally {
    await AppDataSource.destroy();
  }
});

afterAll(async () => {
  if (AppDataSource.isInitialized) await AppDataSource.destroy();
  if (created) await runAdminQuery(`DROP DATABASE "${databaseName}"`);
  if (runtimeRole) await runAdminQuery(`DROP ROLE "${runtimeRole}"`);
});

/** 仅用于临时库的 DDL 与离线迁移，应用本身始终使用受限连接。 */
export async function migrationDatabase() {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  return AppDataSource;
}
