import { MigrationInterface, QueryRunner } from 'typeorm';

export class DropApartmentOperationStatus1793232000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "apartments" DROP COLUMN "operationStatus"`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."apartments_operationstatus_enum"`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."apartments_operationstatus_enum" AS ENUM('NORMAL', 'RENOVATING')`,
    );
    await queryRunner.query(
      `ALTER TABLE "apartments" ADD "operationStatus" "public"."apartments_operationstatus_enum" NOT NULL DEFAULT 'NORMAL'`,
    );
  }
}
