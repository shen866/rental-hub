import { AppDataSource } from '../src/database/data-source';

describe('首次安装和重复迁移', () => {
  beforeAll(() => AppDataSource.initialize());
  afterAll(() => AppDataSource.destroy());

  it('空库迁移后等待管理员完成向导，并提供预置费用字典', async () => {
    const state = await AppDataSource.query(
      "SELECT initialized FROM system_state WHERE key = 'default'",
    );
    expect(state).toEqual([{ initialized: false }]);
    const fees = await AppDataSource.query('SELECT name FROM fee_types');
    expect(fees).toEqual(
      expect.arrayContaining([
        { name: '管理费' },
        { name: '卫生费' },
        { name: '电梯费' },
        { name: '物业费' },
        { name: '网络费' },
        { name: '其他' },
      ]),
    );
  });

  it('再次执行迁移时没有待执行项', async () => {
    await expect(AppDataSource.runMigrations()).resolves.toEqual([]);
  });
});
