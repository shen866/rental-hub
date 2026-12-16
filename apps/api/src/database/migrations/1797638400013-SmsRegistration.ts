import type { MigrationInterface, QueryRunner } from 'typeorm';

export class SmsRegistration1797638400013 implements MigrationInterface {
  /** 历史账号的联系号码未经验证，不能直接用于改密。 */
  async up(runner: QueryRunner) {
    await runner.query(`
      ALTER TABLE users ADD COLUMN "smsRegistered" boolean NOT NULL DEFAULT false;
      CREATE TABLE sms_challenges (
        recipient text PRIMARY KEY, purpose text NOT NULL,
        digest text, attempts integer NOT NULL DEFAULT 0,
        "sentAt" timestamptz NOT NULL DEFAULT now(),
        "expiresAt" timestamptz NOT NULL
      );
      CREATE INDEX sms_expiry ON sms_challenges ("expiresAt");
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query(
      'DROP TABLE sms_challenges; ALTER TABLE users DROP COLUMN "smsRegistered"',
    );
  }
}
