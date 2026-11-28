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

  it('空库直接使用当前业务字段', async () => {
    const obsolete =
      (await AppDataSource.query(`SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='public' AND (table_name,column_name) IN (
      ('tenants','isPlaceholder'),('leases','keyDepositAmount'),('leases','managementFee'),('apartments','pricingMode'),('rooms','layout'),
      ('master_leases','utilityBillingMode'),('master_leases','waterUnitPrice'),('master_leases','powerUnitPrice'),('master_leases','freeRentDays'))`)) as unknown[];
    expect(obsolete).toEqual([]);
  });

  it('数据库直接写入的空白联系信息归空，并保留真实文本', async () => {
    const rows: unknown = await AppDataSource.query(
      `INSERT INTO bookings ("contactName",phone,note) VALUES ('王女士',E' \t',' ') RETURNING "contactName",phone,note`,
    );
    expect(rows).toEqual([{ contactName: '王女士', phone: null, note: null }]);
  });

  it('再次执行迁移时没有待执行项', async () => {
    await expect(AppDataSource.runMigrations()).resolves.toEqual([]);
  });
});
