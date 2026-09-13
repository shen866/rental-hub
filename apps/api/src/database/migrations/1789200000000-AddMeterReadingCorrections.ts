import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 抄表读数更正留痕：给 meter_readings 增加更正审计字段，使「录错读数」可以更正而非只能换表/回零造数。
 *
 * - correctedAt / correctedById / correctionNote：最近一次更正的时间、经办人与原因；
 * - previousValue / previousReadingDate：本次更正改掉的原表盘读数与抄表日期，
 *   让被更正记录自身可自证「从什么改成了什么」。
 *
 * 说明：读数只改不删，历史更正逐次覆盖上述字段；完整的操作审计表（R30）落地后
 * 可在此之上补充持久化，字段语义不变。
 */
export class AddMeterReadingCorrections1789200000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "meter_readings" ADD "correctedAt" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "meter_readings" ADD "correctedById" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "meter_readings" ADD "correctionNote" character varying`,
    );
    await queryRunner.query(
      `ALTER TABLE "meter_readings" ADD "previousValue" numeric(12,2)`,
    );
    await queryRunner.query(
      `ALTER TABLE "meter_readings" ADD "previousReadingDate" date`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "meter_readings" DROP COLUMN "previousReadingDate"`,
    );
    await queryRunner.query(
      `ALTER TABLE "meter_readings" DROP COLUMN "previousValue"`,
    );
    await queryRunner.query(
      `ALTER TABLE "meter_readings" DROP COLUMN "correctionNote"`,
    );
    await queryRunner.query(
      `ALTER TABLE "meter_readings" DROP COLUMN "correctedById"`,
    );
    await queryRunner.query(
      `ALTER TABLE "meter_readings" DROP COLUMN "correctedAt"`,
    );
  }
}
