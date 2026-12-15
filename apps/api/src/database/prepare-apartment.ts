import { readFileSync } from 'node:fs';
import { convertSnapshot, quarantineInventory } from './snapshot-scope';
import { AppDataSource } from './data-source';
import { prepareApartmentRuntime } from './apartment-runtime';

/** 迁移进程持有 DATABASE_URL，服务进程只使用 APARTMENT_RUNTIME_USER 对应的独立连接。 */
async function run() {
  const role = process.env.APARTMENT_RUNTIME_USER;
  if (!role) throw new Error('请指定 APARTMENT_RUNTIME_USER');
  await AppDataSource.initialize();
  try {
    if (await AppDataSource.showMigrations())
      throw new Error('请先执行数据库迁移');
    const file = process.env.APARTMENT_SNAPSHOT_PLAN;
    if (file) {
      const plan: unknown = JSON.parse(readFileSync(file, 'utf8'));
      const result = await AppDataSource.transaction(async (manager) => ({
        balances: await convertSnapshot(manager, plan, role),
        quarantine: await quarantineInventory(manager),
      }));
      console.log(JSON.stringify(result));
      return;
    }
    await AppDataSource.transaction((manager) =>
      prepareApartmentRuntime(manager, role),
    );
  } finally {
    await AppDataSource.destroy();
  }
}
void run();
