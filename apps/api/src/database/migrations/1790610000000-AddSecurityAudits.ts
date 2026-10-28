import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSecurityAudits1790610000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE "users" ADD COLUMN "disabledAt" TIMESTAMP WITH TIME ZONE`,
    );
    await runner.query(
      `CREATE TABLE "operation_audits" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "action" character varying(100) NOT NULL, "outcome" character varying(20) NOT NULL DEFAULT 'SUCCESS', "actorId" uuid, "targetType" character varying(50), "targetId" character varying(100), "details" jsonb, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_operation_audits" PRIMARY KEY ("id"))`,
    );
    await runner.query(
      `CREATE INDEX "IDX_operation_audits_action" ON "operation_audits" ("action")`,
    );
    await runner.query(
      `CREATE INDEX "IDX_operation_audits_actorId" ON "operation_audits" ("actorId")`,
    );
    await runner.query(
      `CREATE INDEX "IDX_operation_audits_createdAt" ON "operation_audits" ("createdAt")`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`DROP TABLE "operation_audits"`);
    await runner.query(`ALTER TABLE "users" DROP COLUMN "disabledAt"`);
  }
}
