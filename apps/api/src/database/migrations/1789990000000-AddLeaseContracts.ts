import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 租约合同照片：新增 lease_contracts 表——
 * 租约纸质合同影像件按归属侧（租客侧 TENANT / 房东侧 LANDLORD）分组保存，
 * 文件内容 bytea 入库，列表/详情不加载文件内容（select: false）。
 */
export class AddLeaseContracts1789990000000 implements MigrationInterface {
  name = 'AddLeaseContracts1789990000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."lease_contracts_side_enum" AS ENUM ('TENANT', 'LANDLORD')`,
    );
    await queryRunner.query(
      `CREATE TABLE "lease_contracts" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "leaseId" uuid NOT NULL,
        "side" "public"."lease_contracts_side_enum" NOT NULL,
        "originalName" character varying NOT NULL,
        "contentType" character varying NOT NULL,
        "size" integer NOT NULL,
        "data" bytea NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_lease_contracts" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_lease_contracts_lease_side" ON "lease_contracts" ("leaseId", "side")`,
    );
    await queryRunner.query(
      `ALTER TABLE "lease_contracts" ADD CONSTRAINT "FK_lease_contracts_lease" FOREIGN KEY ("leaseId") REFERENCES "leases"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "lease_contracts" DROP CONSTRAINT "FK_lease_contracts_lease"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_lease_contracts_lease_side"`,
    );
    await queryRunner.query(`DROP TABLE "lease_contracts"`);
    await queryRunner.query(`DROP TYPE "public"."lease_contracts_side_enum"`);
  }
}
