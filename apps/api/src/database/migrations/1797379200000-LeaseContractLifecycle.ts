import { MigrationInterface, QueryRunner } from 'typeorm';

/** 保留签约、结算和交割凭据，按合同结果及占用归属重建租约索引。 */
export class LeaseContractLifecycle1797379200000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      DROP INDEX uq_leases_room_active;
      ALTER TABLE leases ADD "legacyStage" varchar, ADD "openingUsageFrom" date,
        ADD "renewedFromLeaseId" uuid CONSTRAINT fk_lease_renewed_from REFERENCES leases(id),
        ADD "managementHandoverId" uuid CONSTRAINT fk_lease_management_handover
          REFERENCES management_handovers("masterLeaseId") DEFERRABLE INITIALLY DEFERRED;
      DO $$ BEGIN
        IF to_regclass('lease_continuation_before_rollback') IS NOT NULL THEN
          UPDATE leases l SET "renewedFromLeaseId"=r."renewedFromLeaseId","openingUsageFrom"=r."openingUsageFrom"
            FROM lease_continuation_before_rollback r WHERE l.id=r.id;
          DROP TABLE lease_continuation_before_rollback;
        END IF;
      END $$;
      SET CONSTRAINTS ALL IMMEDIATE;
      CREATE UNIQUE INDEX uq_lease_renewed_from ON leases ("renewedFromLeaseId") WHERE "renewedFromLeaseId" IS NOT NULL;
      UPDATE leases l SET "managementHandoverId"=h."masterLeaseId", "terminatedAt"=h."handedOverAt"
        FROM management_handovers h, LATERAL jsonb_array_elements(h.leases) item
        WHERE l.status='HANDED_OVER' AND item->>'leaseRef'=l.ref;
      DO $$ BEGIN
        IF EXISTS (SELECT FROM leases WHERE status='HANDED_OVER' AND "managementHandoverId" IS NULL) THEN
          RAISE EXCEPTION '交割租约缺少对应的交割档案，无法确定交割归属';
        END IF;
      END $$;
      UPDATE leases SET "legacyStage"=status::text
        WHERE status IN ('DRAFT','PENDING_PAYMENT','PENDING_START','TRANSFER_OUT','TRANSFER_OUT_EARLY','VOID');
      UPDATE leases l SET status='EXPIRED', "terminatedAt"=COALESCE("terminatedAt","updatedAt")
        WHERE status='RENEWED' OR (status='TERMINATED' AND "endDate" IS NOT NULL AND EXISTS
          (SELECT FROM checkouts c WHERE c."leaseId"=l.id AND c.status='SETTLED'
            AND c."terminateDate">=GREATEST(l."signedEndDate",l."endDate")));
      UPDATE leases SET status=CASE WHEN status IN ('HANDED_OVER','TERMINATED_EARLY','DRAFT','VOID')
        THEN 'TERMINATED' ELSE 'ACTIVE' END::leases_status_enum
        WHERE status NOT IN ('ACTIVE','TERMINATED','EXPIRED');
      SET CONSTRAINTS ALL IMMEDIATE;
      ALTER TABLE leases ALTER COLUMN status DROP DEFAULT;
      ALTER TYPE leases_status_enum RENAME TO leases_status_before_lifecycle;
      CREATE TYPE leases_status_enum AS ENUM ('ACTIVE','TERMINATED','EXPIRED');
      ALTER TABLE leases ALTER COLUMN status TYPE leases_status_enum USING status::text::leases_status_enum;
      DROP TYPE leases_status_before_lifecycle;
      ALTER TABLE leases ALTER COLUMN status SET DEFAULT 'ACTIVE',
        ADD CONSTRAINT chk_lease_contract_status CHECK(status IN ('ACTIVE','TERMINATED','EXPIRED')),
        ADD "occupiesRoom" boolean GENERATED ALWAYS AS ("terminatedAt" IS NULL AND status IN ('ACTIVE','EXPIRED')) STORED;
      CREATE UNIQUE INDEX uq_leases_room_active ON leases ("roomId") WHERE "occupiesRoom" AND "deletedAt" IS NULL;
    `);
    // 已经原地转为不定期的合同保留原编号与已出账务，新约从已出账游标继续。
    await runner.query(`
      DO $$ DECLARE old leases; successor uuid; next_ref bigint; BEGIN
        SELECT COALESCE(max(substring(ref FROM 3)::bigint),0) INTO next_ref FROM leases WHERE ref ~ '^ZL[0-9]{1,16}$';
        FOR old IN SELECT * FROM leases WHERE "originalEndDate" IS NOT NULL AND "endDate" IS NULL
          AND status='ACTIVE' AND "deletedAt" IS NULL ORDER BY id LOOP
          next_ref := next_ref+1;
          UPDATE leases SET status='EXPIRED',"endDate"=old."originalEndDate",
            "terminatedAt"=(old."originalEndDate"+1)::timestamp AT TIME ZONE 'Asia/Shanghai',
            "plannedTransferDate"=NULL,"plannedTransferRoomId"=NULL,"originalEndDate"=NULL WHERE id=old.id;
          INSERT INTO leases (ref,"roomId","tenantId","masterLeaseId","renewedFromLeaseId","startDate","rentAmount","rentCycle",
            "waterUnitPrice","powerUnitPrice","paymentDay","depositAmount","autoRenew","autoRenewedAt","nextBillingDate",
            "plannedTransferDate","plannedTransferRoomId")
            VALUES ('ZL'||lpad(next_ref::text,GREATEST(4,length(next_ref::text)),'0'),old."roomId",old."tenantId",old."masterLeaseId",old.id,
              old."originalEndDate"+1,old."rentAmount",old."rentCycle",old."waterUnitPrice",old."powerUnitPrice",old."paymentDay",
              old."depositAmount",false,old."autoRenewedAt",GREATEST(old."nextBillingDate",old."originalEndDate"+1),
              old."plannedTransferDate",old."plannedTransferRoomId") RETURNING id INTO successor;
          INSERT INTO lease_fees ("leaseId",name,type,amount,"feeTypeId")
            SELECT successor,name,type,amount,"feeTypeId" FROM lease_fees WHERE "leaseId"=old.id AND "deletedAt" IS NULL;
          UPDATE deposits SET "leaseId"=successor WHERE "leaseId"=old.id;
          UPDATE key_records SET "leaseId"=successor WHERE "leaseId"=old.id;
          UPDATE lease_checkout_plans SET "leaseId"=successor WHERE "leaseId"=old.id;
          UPDATE lease_charges SET "leaseId"=successor,
            "prepaidThrough"=GREATEST("prepaidThrough",(old."startDate"+make_interval(months=>"nextMonth"))::date-1),
            "nextMonth"=0 WHERE "leaseId"=old.id AND ("stopDate" IS NULL OR "stopDate">old."originalEndDate");
          IF EXISTS (SELECT FROM lease_import_details WHERE "leaseId"=old.id) THEN
            PERFORM save_lease_import_handover(successor, details||jsonb_build_object('leaseRef',(SELECT ref FROM leases WHERE id=successor),
              'termType','不定期','rentFrom',GREATEST((details->>'rentFrom')::date,old."originalEndDate"+1)))
              FROM lease_import_details WHERE "leaseId"=old.id;
          END IF;
        END LOOP;
      END $$;
      CREATE TABLE lease_transfer_plans (
        "leaseId" uuid PRIMARY KEY REFERENCES leases ON DELETE CASCADE,
        "handoverDate" date NOT NULL, "targetRoomId" uuid NOT NULL REFERENCES rooms
      );
      INSERT INTO lease_transfer_plans SELECT id,"plannedTransferDate","plannedTransferRoomId" FROM leases WHERE "plannedTransferDate" IS NOT NULL;
      SET CONSTRAINTS ALL IMMEDIATE;
      ALTER TABLE leases DROP COLUMN "plannedTransferDate", DROP COLUMN "plannedTransferRoomId";
    `);
  }

  /** 保留已生成的两份合同，将已退出占用的到期原约映射回旧版历史记录。 */
  async down(runner: QueryRunner) {
    await runner.query(`
      CREATE TABLE lease_continuation_before_rollback AS
        SELECT id,"renewedFromLeaseId","openingUsageFrom" FROM leases WHERE "renewedFromLeaseId" IS NOT NULL;
      ALTER TABLE leases ADD "plannedTransferDate" date, ADD "plannedTransferRoomId" uuid CONSTRAINT fk_lease_planned_transfer_room REFERENCES rooms,
        ADD CONSTRAINT chk_lease_transfer_plan CHECK (("plannedTransferDate" IS NULL) = ("plannedTransferRoomId" IS NULL));
      UPDATE leases l SET "plannedTransferDate"=p."handoverDate","plannedTransferRoomId"=p."targetRoomId" FROM lease_transfer_plans p WHERE p."leaseId"=l.id;
      DROP TABLE lease_transfer_plans;
      DROP INDEX uq_leases_room_active;
      ALTER TABLE leases DROP COLUMN "occupiesRoom", DROP CONSTRAINT chk_lease_contract_status;
      ALTER TABLE leases ALTER COLUMN status DROP DEFAULT;
      ALTER TYPE leases_status_enum RENAME TO leases_contract_status;
      CREATE TYPE leases_status_enum AS ENUM ('DRAFT','ACTIVE','TERMINATING','TERMINATED','EXPIRED','RENEWED','PENDING_PAYMENT',
        'TERMINATED_EARLY','VOID','RENEWING','HANDED_OVER','PENDING_START','TRANSFER_OUT','TRANSFER_OUT_EARLY');
      ALTER TABLE leases ALTER COLUMN status TYPE leases_status_enum USING status::text::leases_status_enum;
      DROP TYPE leases_contract_status;
      UPDATE leases SET status=CASE WHEN "managementHandoverId" IS NOT NULL THEN 'HANDED_OVER'::leases_status_enum
        WHEN "legacyStage" IS NOT NULL THEN "legacyStage"::leases_status_enum
        WHEN status='EXPIRED' AND "terminatedAt" IS NOT NULL THEN 'RENEWED'::leases_status_enum
        WHEN status='ACTIVE' AND "endDate" IS NULL THEN 'RENEWING'::leases_status_enum
        WHEN status='TERMINATED' AND EXISTS (SELECT FROM checkouts c WHERE c."leaseId"=leases.id
          AND c.status='SETTLED' AND c."terminateDate"<GREATEST(leases."signedEndDate",leases."endDate")) THEN 'TERMINATED_EARLY'::leases_status_enum
        ELSE status END;
      SET CONSTRAINTS ALL IMMEDIATE;
      ALTER TABLE leases DROP COLUMN "legacyStage", DROP COLUMN "openingUsageFrom", DROP COLUMN "managementHandoverId", DROP COLUMN "renewedFromLeaseId",
        ALTER COLUMN status SET DEFAULT 'DRAFT';
      CREATE UNIQUE INDEX uq_leases_room_active ON leases ("roomId") WHERE status IN
        ('PENDING_PAYMENT','ACTIVE','RENEWING','EXPIRED','PENDING_START','TRANSFER_OUT','TRANSFER_OUT_EARLY','TERMINATING');
    `);
  }
}
