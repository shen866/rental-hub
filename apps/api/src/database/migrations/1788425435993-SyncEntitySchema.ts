import { MigrationInterface, QueryRunner } from 'typeorm';

export class SyncEntitySchema1788425435993 implements MigrationInterface {
  name = 'SyncEntitySchema1788425435993';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "public"."apartments_operation_status_enum" RENAME TO "apartments_operation_status_enum_old"`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."apartments_operationstatus_enum" AS ENUM('NORMAL', 'RENOVATING')`,
    );
    await queryRunner.query(
      `ALTER TABLE "apartments" ALTER COLUMN "operationStatus" DROP DEFAULT`,
    );
    await queryRunner.query(
      `ALTER TABLE "apartments" ALTER COLUMN "operationStatus" TYPE "public"."apartments_operationstatus_enum" USING "operationStatus"::"text"::"public"."apartments_operationstatus_enum"`,
    );
    await queryRunner.query(
      `ALTER TABLE "apartments" ALTER COLUMN "operationStatus" SET DEFAULT 'NORMAL'`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."apartments_operation_status_enum_old"`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."import_batch_status_enum" RENAME TO "import_batch_status_enum_old"`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."import_batches_status_enum" AS ENUM('PENDING', 'COMPLETED', 'FAILED')`,
    );
    await queryRunner.query(
      `ALTER TABLE "import_batches" ALTER COLUMN "status" DROP DEFAULT`,
    );
    await queryRunner.query(
      `ALTER TABLE "import_batches" ALTER COLUMN "status" TYPE "public"."import_batches_status_enum" USING "status"::"text"::"public"."import_batches_status_enum"`,
    );
    await queryRunner.query(
      `ALTER TABLE "import_batches" ALTER COLUMN "status" SET DEFAULT 'PENDING'`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."import_batch_status_enum_old"`,
    );
    await queryRunner.query(
      `ALTER TABLE "import_batches" DROP COLUMN "operatorId"`,
    );
    await queryRunner.query(
      `ALTER TABLE "import_batches" ADD "operatorId" character varying`,
    );
    await queryRunner.query(
      `ALTER TABLE "import_batches" DROP COLUMN "createdAt"`,
    );
    await queryRunner.query(
      `ALTER TABLE "import_batches" ADD "createdAt" TIMESTAMP NOT NULL DEFAULT now()`,
    );
    await queryRunner.query(
      `ALTER TABLE "import_batches" DROP COLUMN "updatedAt"`,
    );
    await queryRunner.query(
      `ALTER TABLE "import_batches" ADD "updatedAt" TIMESTAMP NOT NULL DEFAULT now()`,
    );
    await queryRunner.query(
      `ALTER TABLE "system_state" DROP COLUMN "createdAt"`,
    );
    await queryRunner.query(
      `ALTER TABLE "system_state" ADD "createdAt" TIMESTAMP NOT NULL DEFAULT now()`,
    );
    await queryRunner.query(
      `ALTER TABLE "system_state" DROP COLUMN "updatedAt"`,
    );
    await queryRunner.query(
      `ALTER TABLE "system_state" ADD "updatedAt" TIMESTAMP NOT NULL DEFAULT now()`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "system_state" DROP COLUMN "updatedAt"`,
    );
    await queryRunner.query(
      `ALTER TABLE "system_state" ADD "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`,
    );
    await queryRunner.query(
      `ALTER TABLE "system_state" DROP COLUMN "createdAt"`,
    );
    await queryRunner.query(
      `ALTER TABLE "system_state" ADD "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`,
    );
    await queryRunner.query(
      `ALTER TABLE "import_batches" DROP COLUMN "updatedAt"`,
    );
    await queryRunner.query(
      `ALTER TABLE "import_batches" ADD "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`,
    );
    await queryRunner.query(
      `ALTER TABLE "import_batches" DROP COLUMN "createdAt"`,
    );
    await queryRunner.query(
      `ALTER TABLE "import_batches" ADD "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`,
    );
    await queryRunner.query(
      `ALTER TABLE "import_batches" DROP COLUMN "operatorId"`,
    );
    await queryRunner.query(
      `ALTER TABLE "import_batches" ADD "operatorId" uuid`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."import_batch_status_enum_old" AS ENUM('PENDING', 'COMPLETED', 'FAILED')`,
    );
    await queryRunner.query(
      `ALTER TABLE "import_batches" ALTER COLUMN "status" DROP DEFAULT`,
    );
    await queryRunner.query(
      `ALTER TABLE "import_batches" ALTER COLUMN "status" TYPE "public"."import_batch_status_enum_old" USING "status"::"text"::"public"."import_batch_status_enum_old"`,
    );
    await queryRunner.query(
      `ALTER TABLE "import_batches" ALTER COLUMN "status" SET DEFAULT 'PENDING'`,
    );
    await queryRunner.query(`DROP TYPE "public"."import_batches_status_enum"`);
    await queryRunner.query(
      `ALTER TYPE "public"."import_batch_status_enum_old" RENAME TO "import_batch_status_enum"`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."apartments_operation_status_enum_old" AS ENUM('NORMAL', 'RENOVATING')`,
    );
    await queryRunner.query(
      `ALTER TABLE "apartments" ALTER COLUMN "operationStatus" DROP DEFAULT`,
    );
    await queryRunner.query(
      `ALTER TABLE "apartments" ALTER COLUMN "operationStatus" TYPE "public"."apartments_operation_status_enum_old" USING "operationStatus"::"text"::"public"."apartments_operation_status_enum_old"`,
    );
    await queryRunner.query(
      `ALTER TABLE "apartments" ALTER COLUMN "operationStatus" SET DEFAULT 'NORMAL'`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."apartments_operationstatus_enum"`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."apartments_operation_status_enum_old" RENAME TO "apartments_operation_status_enum"`,
    );
  }
}
