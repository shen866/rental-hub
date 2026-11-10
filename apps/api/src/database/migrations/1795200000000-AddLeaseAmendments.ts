import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLeaseAmendments1795200000000 implements MigrationInterface {
  name = 'AddLeaseAmendments1795200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "lease_amendments" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "leaseId" uuid NOT NULL,
        "before" jsonb NOT NULL,
        "after" jsonb NOT NULL,
        "operatorId" uuid NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_lease_amendments" PRIMARY KEY ("id"),
        CONSTRAINT "FK_lease_amendments_lease" FOREIGN KEY ("leaseId") REFERENCES "leases"("id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_lease_amendments_lease_created" ON "lease_amendments" ("leaseId", "createdAt" DESC)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "lease_amendments"`);
  }
}
