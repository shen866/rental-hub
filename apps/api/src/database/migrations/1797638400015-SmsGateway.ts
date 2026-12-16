import type { MigrationInterface, QueryRunner } from 'typeorm';

export class SmsGateway1797638400015 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query('ALTER TABLE platform_defaults ADD COLUMN sms jsonb');
  }
  async down(runner: QueryRunner) {
    await runner.query('ALTER TABLE platform_defaults DROP COLUMN sms');
  }
}
