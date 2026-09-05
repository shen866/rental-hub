import { MigrationInterface, QueryRunner } from 'typeorm';

/** 保留历史倍率列供审计，新计费不读取；历史读数衔接量默认为零。 */
export class AddMeterReadingTransitions1788600000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "meter_readings" ADD "usageOffset" numeric(16,2) NOT NULL DEFAULT 0, ADD "transition" jsonb`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "meter_readings" DROP COLUMN "transition", DROP COLUMN "usageOffset"`,
    );
  }
}
