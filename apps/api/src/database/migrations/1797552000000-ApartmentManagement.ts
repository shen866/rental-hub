import type { MigrationInterface, QueryRunner } from 'typeorm';

/** 当前承包关系归租务；公寓查询投影由经营权交付和退出事实生成。 */
export class ApartmentManagement1797552000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      CREATE TABLE apartment_management (
        "apartmentId" uuid PRIMARY KEY REFERENCES apartments(id),
        "currentMasterLeaseId" uuid,
        "lastEndedMasterLeaseId" uuid REFERENCES master_leases(id),
        CONSTRAINT fk_management_current_contract FOREIGN KEY ("currentMasterLeaseId","apartmentId")
          REFERENCES master_leases(id,"apartmentId")
      );
      INSERT INTO apartment_management ("apartmentId","currentMasterLeaseId") SELECT id,"currentMasterLeaseId" FROM apartments
        WHERE "currentMasterLeaseId" IS NOT NULL OR status='CLOSED';
      UPDATE master_leases SET "deliveredAt"=COALESCE("deliveredAt","startDate"::timestamp AT TIME ZONE 'Asia/Shanghai');
      ALTER TABLE master_leases ADD COLUMN "exitMethod" text CHECK ("exitMethod" IN ('RETURN','HANDOVER'));
      UPDATE master_leases m SET "exitMethod"=CASE WHEN EXISTS
        (SELECT 1 FROM management_handovers h WHERE h."masterLeaseId"=m.id) THEN 'HANDOVER' ELSE 'RETURN' END
        WHERE m."terminatedAt" IS NOT NULL OR m."isTerminating";
      ALTER TABLE apartments DROP COLUMN "currentMasterLeaseId", DROP COLUMN status;
      CREATE VIEW apartment_overview AS SELECT a.*,
        (SELECT r."currentMasterLeaseId" FROM apartment_management r WHERE r."apartmentId"=a.id) AS "currentMasterLeaseId",
        COALESCE((SELECT CASE WHEN r."currentMasterLeaseId" IS NULL THEN 'CLOSED'
          WHEN m."deliveredAt" IS NULL THEN 'PREPARING' ELSE 'OPERATING' END
          FROM apartment_management r LEFT JOIN master_leases m ON m.id=r."currentMasterLeaseId"
          WHERE r."apartmentId"=a.id),'PREPARING') AS status,
        EXISTS(SELECT 1 FROM apartment_management r JOIN master_leases m ON m.id=r."currentMasterLeaseId"
          WHERE r."apartmentId"=a.id AND m.status='ACTIVE' AND m."deliveredAt" IS NOT NULL
          AND m."endDate">=(now() AT TIME ZONE 'Asia/Shanghai')::date AND m."exitMethod" IS NULL AND NOT m."isTerminating") AS "canRent"
        FROM apartments a;
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query(`
      DROP VIEW apartment_overview;
      ALTER TABLE apartments ADD COLUMN status apartments_status_enum NOT NULL DEFAULT 'PREPARING',
        ADD COLUMN "currentMasterLeaseId" uuid;
      UPDATE apartments a SET "currentMasterLeaseId"=r."currentMasterLeaseId",
        status=(CASE WHEN m.id IS NULL THEN 'CLOSED' WHEN m.status='EXPIRED' THEN 'PENDING' ELSE 'OPERATING' END)::apartments_status_enum
        FROM apartment_management r LEFT JOIN master_leases m ON m.id=r."currentMasterLeaseId" WHERE r."apartmentId"=a.id;
      ALTER TABLE apartments ADD CONSTRAINT fk_apartment_current_contract FOREIGN KEY ("currentMasterLeaseId",id)
        REFERENCES master_leases(id,"apartmentId");
      DROP TABLE apartment_management;
      ALTER TABLE master_leases DROP COLUMN "exitMethod";
    `);
  }
}
