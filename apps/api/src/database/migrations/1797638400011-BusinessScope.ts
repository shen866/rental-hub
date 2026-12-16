import type { MigrationInterface, QueryRunner } from 'typeorm';
import { businessTables } from '../business-scope';
export class BusinessScope1797638400011 implements MigrationInterface {
  /** 仅扩表。历史数据经隔离快照核对并显式准备运行角色后才能启用。 */
  async up(runner: QueryRunner) {
    await runner.query(
      businessTables
        .map((table) => 'ALTER TABLE ' + table + ' ADD COLUMN "scopeId" uuid;')
        .join('\n'),
    );
    await runner.query(`CREATE OR REPLACE VIEW lease_import_details AS SELECT h."leaseId",
        (to_jsonb(h)-'scopeId'-'leaseId'-'revision'-'revokedAt'-'openingKeyDepositId'
        ||jsonb_strip_nulls(jsonb_build_object('revision',h.revision,'revokedAt',h."revokedAt",'openingKeyDepositId',h."openingKeyDepositId"))
        ||jsonb_build_object('leaseRef',l.ref,'sourceName',b."fileName",'cutoffDate',c."cutoffDate")) AS details
        FROM lease_import_handovers h JOIN leases l ON l.id=h."leaseId"
        JOIN lease_import_cutoffs c ON c."batchId"=h."batchId" JOIN import_batches b ON b.id=c."batchId";
 CREATE TABLE apartment_jobs (
 "apartmentId" uuid NOT NULL REFERENCES apartment_access, day date NOT NULL,stage text NOT NULL,
 "claimId" uuid, "claimedUntil" timestamptz, "finishedAt" timestamptz,
 attempts int NOT NULL DEFAULT 0, "failedIds" uuid[], PRIMARY KEY ("apartmentId",day,stage));
 ALTER TABLE apartment_access ADD COLUMN "billingStart" date NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Shanghai')::date);
 ALTER TABLE apartment_service_breaks ADD COLUMN "confirmedAt" timestamptz;
 CREATE TABLE apartment_mappings ("apartmentId" uuid NOT NULL,kind text NOT NULL,"oldId" uuid NOT NULL,"newId" uuid NOT NULL,PRIMARY KEY ("apartmentId",kind,"oldId"));
 ALTER TABLE system_state ADD COLUMN "scopeVersion" int NOT NULL DEFAULT 0;`);
  }
  async down(runner: QueryRunner) {
    await runner.query(`DO $$ BEGIN IF EXISTS(SELECT FROM system_state WHERE "apartmentMode") THEN RAISE EXCEPTION '公寓库不可降级';END IF;END $$;
 ALTER TABLE apartment_access DROP COLUMN "billingStart"; ALTER TABLE apartment_service_breaks DROP COLUMN "confirmedAt"; DROP TABLE apartment_mappings,apartment_jobs; ALTER TABLE system_state DROP COLUMN "scopeVersion";`);
    await runner.query(
      businessTables
        .map((table) => 'ALTER TABLE ' + table + ' DROP COLUMN "scopeId";')
        .join('\n'),
    );
  }
}
