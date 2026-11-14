import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRenovatingRoomStatus1795400003000 implements MigrationInterface {
  name = 'AddRenovatingRoomStatus1795400003000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "public"."rooms_status_enum" ADD VALUE IF NOT EXISTS 'RENOVATING'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "rooms" SET "status" = 'VACANT' WHERE "status" = 'RENOVATING'`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."rooms_status_enum" RENAME TO "rooms_status_enum_old"`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."rooms_status_enum" AS ENUM('PENDING_HANDOVER', 'VACANT', 'RESERVED', 'OCCUPIED', 'PREPARING', 'EXITED')`,
    );
    await queryRunner.query(
      `ALTER TABLE "rooms" ALTER COLUMN "status" TYPE "public"."rooms_status_enum" USING "status"::text::"public"."rooms_status_enum"`,
    );
    await queryRunner.query(`DROP TYPE "public"."rooms_status_enum_old"`);
  }
}
