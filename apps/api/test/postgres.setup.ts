import { Client } from 'pg';
import { AppDataSource } from '../src/database/data-source';
import { adminUrl, databaseName } from './env.setup';

let created = false;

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
  if (created) await runAdminQuery(`DROP DATABASE "${databaseName}"`);
});
