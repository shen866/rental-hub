import { AppDataSource } from '../src/database/data-source';
import { UserLoginAccount1795478400007 } from '../src/database/migrations/1795478400007-UserLoginAccount';

describe('存量登录账号升级', () => {
  beforeAll(() => AppDataSource.initialize());
  afterAll(() => AppDataSource.destroy());

  it('保留旧登录凭据，更新联系手机号后账号保持原值', async () => {
    const query = AppDataSource.createQueryRunner();
    await query.startTransaction();
    try {
      await query.query(`
        CREATE TEMP TABLE users (
          phone varchar NOT NULL CONSTRAINT "UQ_a000cca60bcf04454e727699490" UNIQUE,
          username varchar NOT NULL,
          "passwordHash" varchar NOT NULL
        );
        INSERT INTO users VALUES ('13800000000', '老用户', 'existing-hash');
      `);
      await new UserLoginAccount1795478400007().up(query);
      expect(await query.query('SELECT * FROM users')).toEqual([
        {
          account: '13800000000',
          phone: '13800000000',
          username: '老用户',
          passwordHash: 'existing-hash',
        },
      ]);
      await query.query('UPDATE users SET phone = NULL');
      expect(await query.query('SELECT account, phone FROM users')).toEqual([
        { account: '13800000000', phone: null },
      ]);
    } finally {
      await query.rollbackTransaction();
      await query.release();
    }
  });
});
