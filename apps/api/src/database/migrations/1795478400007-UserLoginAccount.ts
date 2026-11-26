import type { MigrationInterface, QueryRunner } from 'typeorm';

export class UserLoginAccount1795478400007 implements MigrationInterface {
  /** 保留原登录凭据，并将联系人手机号独立为可选资料。 */
  async up(query: QueryRunner): Promise<void> {
    await query.query(`
      ALTER TABLE users ADD COLUMN account varchar;
      UPDATE users SET account = phone;
      ALTER TABLE users
        ALTER COLUMN account SET NOT NULL,
        ADD UNIQUE (account),
        DROP CONSTRAINT "UQ_a000cca60bcf04454e727699490",
        ALTER COLUMN phone DROP NOT NULL;
    `);
  }

  down(): Promise<void> {
    throw new Error('升级后手机号可为空或重复，回退请恢复升级前备份');
  }
}
