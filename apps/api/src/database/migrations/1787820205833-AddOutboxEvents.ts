import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddOutboxEvents1787820205833 implements MigrationInterface {
  name = 'AddOutboxEvents1787820205833';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."outbox_events_status_enum" AS ENUM('PENDING', 'DISPATCHED', 'FAILED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "outbox_events" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "eventType" character varying NOT NULL, "aggregateType" character varying NOT NULL, "aggregateId" character varying NOT NULL, "payload" jsonb NOT NULL, "status" "public"."outbox_events_status_enum" NOT NULL DEFAULT 'PENDING', "attempts" integer NOT NULL DEFAULT '0', "dispatchedAt" TIMESTAMP WITH TIME ZONE, "lastError" text, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_6689a16c00d09b8089f6237f1d2" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_e10d0e4896a0f24c546f88b84f" ON "outbox_events"  ("status", "createdAt") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_e10d0e4896a0f24c546f88b84f"`,
    );
    await queryRunner.query(`DROP TABLE "outbox_events"`);
    await queryRunner.query(`DROP TYPE "public"."outbox_events_status_enum"`);
  }
}
