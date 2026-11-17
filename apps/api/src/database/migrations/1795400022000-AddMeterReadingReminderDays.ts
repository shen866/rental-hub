import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMeterReadingReminderDays1795400022000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "system_state" ADD "meterReadingReminderDays" integer NOT NULL DEFAULT 7`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "system_state" DROP COLUMN "meterReadingReminderDays"`,
    );
  }
}
