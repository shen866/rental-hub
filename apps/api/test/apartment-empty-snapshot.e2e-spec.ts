import { convertSnapshot } from '../src/database/snapshot-scope';
import { prepareApartmentRuntime } from '../src/database/apartment-runtime';
import { databaseName } from './env.setup';
import { useApartmentRuntime } from './postgres.setup';

it('已初始化但尚无公寓的旧库仍须明确指定平台管理员', async () => {
  await useApartmentRuntime(async (manager, role) => {
    await manager.query('UPDATE system_state SET initialized=true');
    const [admin] = await manager.query<{ id: string }[]>(
      `INSERT INTO users(account,username,"passwordHash") VALUES ('owner','管理员','!') RETURNING id`,
    );
    await expect(prepareApartmentRuntime(manager, role)).rejects.toThrow(
      '不能直接切换',
    );
    const plan = { database: databaseName, adminId: admin.id, apartments: [] };
    const defaults = await manager.query(
      'SELECT name FROM fee_types WHERE "deletedAt" IS NULL ORDER BY name',
    );
    expect(defaults.length).toBeGreaterThan(0);
    await convertSnapshot(manager, plan, role);
    expect(
      await manager.query(
        'SELECT name FROM apartment_fee_defaults ORDER BY name',
      ),
    ).toEqual(defaults);
    expect(
      await manager.query(
        'SELECT name FROM quarantine_fee_types WHERE "deletedAt" IS NULL ORDER BY name',
      ),
    ).toEqual(defaults);
    expect(await manager.query('SELECT "userId" FROM system_admin')).toEqual([
      { userId: admin.id },
    ]);
    expect(await manager.query('SELECT * FROM apartment_access')).toEqual([]);
    expect(
      await manager.query('SELECT "scopeVersion" FROM system_state'),
    ).toEqual([{ scopeVersion: 1 }]);
  });
});
