import { readFileSync } from 'node:fs';
import { convertSnapshot, quarantineInventory } from './snapshot-scope';
import { AppDataSource } from './data-source';
import { prepareApartmentRuntime } from './apartment-runtime';

/** 迁移进程持有 DATABASE_URL，服务进程只使用 APARTMENT_RUNTIME_USER 对应的独立连接。 */
async function run() {
  const runtime = process.env.APARTMENT_RUNTIME_URL
    ? new URL(process.env.APARTMENT_RUNTIME_URL)
    : undefined;
  const role = runtime?.username ?? process.env.APARTMENT_RUNTIME_USER;
  if (runtime) {
    const migration = new URL(process.env.DATABASE_URL!);
    if (
      !['postgresql:', 'postgres:'].includes(runtime.protocol) ||
      runtime.host !== migration.host ||
      runtime.pathname !== migration.pathname ||
      runtime.username === migration.username ||
      !runtime.password ||
      runtime.search ||
      runtime.hash
    )
      throw new Error('请配置同库的独立运行账号与密码');
  }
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
    await AppDataSource.transaction(async (manager) => {
      if (
        runtime &&
        !(
          await manager.query<unknown[]>(
            'SELECT 1 FROM pg_roles WHERE rolname=$1',
            [role],
          )
        ).length
      ) {
        const password = decodeURIComponent(runtime.password);
        if (
          !['rental_hub_app', 'rental_hub_dev_app'].includes(role) ||
          !/^[a-f0-9]{64}$/.test(password)
        )
          throw new Error('请先创建独立运行角色，或使用安装生成的账号与密码');
        await manager.query(
          `CREATE ROLE "${role}" LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD '${password}'`,
        );
      }
      await prepareApartmentRuntime(manager, role);
    });
  } finally {
    await AppDataSource.destroy();
  }
}
void run();
