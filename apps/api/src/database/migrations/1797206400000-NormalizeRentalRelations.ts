import type { MigrationInterface, QueryRunner } from 'typeorm';

/** 按当前列名和类型重建基线的可空文本校验。 */
function optionalTextRules(
  table: 'settlements' | 'apartments',
  fields: string[],
) {
  const normalize = fields
    .map(
      (field) =>
        `IF NEW."${field}" ~ '^[[:space:]]*$' THEN NEW."${field}" := NULL; END IF;`,
    )
    .join(' ');
  return `CREATE OR REPLACE FUNCTION normalize_optional_text_${table}() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN ${normalize} RETURN NEW; END $$;
    CREATE TRIGGER normalize_optional_text BEFORE INSERT OR UPDATE OF ${fields.map((f) => `"${f}"`).join(',')}
    ON ${table} FOR EACH ROW EXECUTE FUNCTION normalize_optional_text_${table}();
    ALTER TABLE ${table} ADD CONSTRAINT chk_optional_text_nonblank CHECK
      (NOT (${fields.map((f) => `"${f}" ~ '^[[:space:]]*$'`).join(' OR ')}));`;
}
const settlementText = [
  'voidReason',
  'terminationReason',
  'rentSettlementMode',
];

/** 房态历史按当日实际分摊比例留痕，恢复旧版时切回房间上的比例列。 */
function roomHistoryTrigger(ratio: string, watchShare: boolean) {
  return `CREATE OR REPLACE FUNCTION record_room_operating_day() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      INSERT INTO room_operating_history VALUES(NEW.id,(now() AT TIME ZONE 'Asia/Shanghai')::date,
        CASE WHEN NEW."deletedAt" IS NOT NULL OR (NEW."importBatchId" IS NOT NULL AND NEW."managedAt" IS NULL)
          THEN 'EXITED' ELSE NEW.status::text END,NEW."handoverOn",${ratio})
      ON CONFLICT ("roomId",since) DO UPDATE SET status=EXCLUDED.status,"handoverOn"=EXCLUDED."handoverOn","shareRatio"=EXCLUDED."shareRatio";
      RETURN NEW;
    END $$;
    CREATE TRIGGER room_operating_day AFTER INSERT OR UPDATE OF status,"handoverOn","managedAt","deletedAt","importBatchId"${watchShare ? ',"shareRatio"' : ''}
    ON rooms FOR EACH ROW EXECUTE FUNCTION record_room_operating_day();`;
}

type OwnershipRule = {
  constraint: string;
  message: string;
  links: string;
  left: string;
  leftId: string;
  right: string;
  rightId: string;
  owner: string;
};

const ownershipRules: OwnershipRule[] = [
  {
    constraint: 'ck_payment_bill_lease',
    message: '收款与费用必须属于同一租约',
    links: 'payment_bills',
    left: 'payments',
    leftId: 'paymentId',
    right: 'bills',
    rightId: 'billId',
    owner: 'leaseId',
  },
  {
    constraint: 'ck_checkout_bill_lease',
    message: '验收单与结算费用必须属于同一租约',
    links: 'checkout_settlement_bills',
    left: 'checkouts',
    leftId: 'checkoutId',
    right: 'bills',
    rightId: 'billId',
    owner: 'leaseId',
  },
  {
    constraint: 'ck_lease_apartment',
    message: '租约的房间与承包合同必须属于同一公寓',
    links: 'leases',
    left: 'master_leases',
    leftId: 'masterLeaseId',
    right: 'rooms',
    rightId: 'roomId',
    owner: 'apartmentId',
  },
  {
    constraint: 'ck_work_order_room_apartment',
    message: '工单与房间必须属于同一公寓',
    links: 'work_order_rooms',
    left: 'maintenance_work_orders',
    leftId: 'workOrderId',
    right: 'rooms',
    rightId: 'roomId',
    owner: 'apartmentId',
  },
];

/** 比较两端实际归属，同时保护已建立的关联；只在迁移持有相关表锁后安装。 */
function enforceOwnership(rule: OwnershipRule) {
  const { constraint, message, links, left, leftId, right, rightId, owner } =
    rule;
  const reject = `RAISE EXCEPTION '%', '${message}' USING ERRCODE='23514', CONSTRAINT='${constraint}'`;
  const mismatch = `FROM ${links} link
    JOIN ${left} a ON a.id=link."${leftId}" JOIN ${right} b ON b.id=link."${rightId}"
    WHERE a."${owner}" IS DISTINCT FROM b."${owner}"`;
  return `DO $$ DECLARE bad_id uuid; BEGIN
    SELECT link."${leftId}" INTO bad_id ${mismatch} LIMIT 1;
    IF FOUND THEN RAISE EXCEPTION '% (%, %)', '${message}','${leftId}',bad_id USING ERRCODE='23514',CONSTRAINT='${constraint}'; END IF;
  END $$;
  CREATE FUNCTION ${constraint}() RETURNS trigger LANGUAGE plpgsql AS $$
  DECLARE left_owner uuid; right_owner uuid;
  BEGIN
    IF TG_RELID='${links}'::regclass THEN
      IF TG_OP='UPDATE' AND NEW."${leftId}"=OLD."${leftId}" AND NEW."${rightId}"=OLD."${rightId}" THEN RETURN NULL; END IF;
      -- 仅新增或换关联时推进两端行版本。单纯的共享行锁无法阻止旧的可重复读快照漏看新关联。
      -- 创建时间保持原值，房态历史与出账的列级触发器都不会被触发。
      UPDATE ${left} SET "createdAt"="createdAt" WHERE id=NEW."${leftId}" RETURNING "${owner}" INTO left_owner;
      UPDATE ${right} SET "createdAt"="createdAt" WHERE id=NEW."${rightId}" RETURNING "${owner}" INTO right_owner;
      IF left_owner IS DISTINCT FROM right_owner THEN ${reject}; END IF;
    ELSIF TG_RELID='${left}'::regclass THEN
      IF EXISTS (SELECT 1 ${mismatch} AND a.id=NEW.id) THEN ${reject}; END IF;
    ELSE
      IF EXISTS (SELECT 1 ${mismatch} AND b.id=NEW.id) THEN ${reject}; END IF;
    END IF;
    RETURN NULL;
  END $$;
  CREATE TRIGGER ${constraint} AFTER INSERT OR UPDATE OF "${leftId}","${rightId}" ON ${links}
    FOR EACH ROW EXECUTE FUNCTION ${constraint}();
  CREATE TRIGGER ${constraint} AFTER UPDATE OF "${owner}" ON ${left}
    FOR EACH ROW WHEN (OLD."${owner}" IS DISTINCT FROM NEW."${owner}") EXECUTE FUNCTION ${constraint}();
  CREATE TRIGGER ${constraint} AFTER UPDATE OF "${owner}" ON ${right}
    FOR EACH ROW WHEN (OLD."${owner}" IS DISTINCT FROM NEW."${owner}") EXECUTE FUNCTION ${constraint}();`;
}

/** 停机迁移。旧值、引用和顺序在同一事务内验证，任一异常会回滚整次切换。 */
export class NormalizeRentalRelations1797206400000 implements MigrationInterface {
  /** 全部关系回填成功后移除对应的旧列，迁移失败时由外层事务一起撤销。 */
  async up(runner: QueryRunner) {
    await runner.query(`
      LOCK TABLE apartments, leases, maintenance_work_orders, work_order_rooms, landlord_deposits,
        roles, rooms, master_leases, checkouts, settlements, meters, lease_contracts
        IN ACCESS EXCLUSIVE MODE;
      LOCK TABLE expenses, master_lease_termination_task_steps IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS (SELECT FROM expenses e JOIN master_leases m ON m.id=e."masterLeaseId"
          WHERE e."apartmentId" IS NOT NULL AND e."apartmentId"<>m."apartmentId") THEN
          RAISE EXCEPTION '应付所在公寓与承包合同不一致';
        END IF;
        IF EXISTS (SELECT FROM master_lease_termination_task_steps WHERE
          "stepKey" IS DISTINCT FROM COALESCE('lease:'||"leaseId"::text,'master-lease')
          OR ("stepType"='LEASE') IS DISTINCT FROM ("leaseId" IS NOT NULL)) THEN
          RAISE EXCEPTION '清退步骤类型或编号与租约不一致';
        END IF;
      END $$;
      ALTER TABLE expenses DROP CONSTRAINT "CHK_expense_source";
      UPDATE expenses SET "apartmentId"=NULL WHERE "masterLeaseId" IS NOT NULL AND "apartmentId" IS NOT NULL;
      ALTER TABLE expenses ADD CONSTRAINT "CHK_expense_source" CHECK (
        num_nonnulls("apartmentId","masterLeaseId")=1 AND (
        (source IN ('CONTRACT','DEPOSIT') AND "masterLeaseId" IS NOT NULL)
        OR (source='MANUAL' AND "expenseCategory" IS NOT NULL AND "occurredDate" IS NOT NULL)));
      ALTER TABLE master_lease_termination_task_steps DROP COLUMN "stepKey", DROP COLUMN "stepType",
        ADD CONSTRAINT uq_termination_step_lease UNIQUE NULLS NOT DISTINCT ("taskId","leaseId");
    `);
    await runner.query(`
      LOCK TABLE payments,payment_allocations IN ACCESS EXCLUSIVE MODE;
      CREATE TABLE payment_bills (
        "paymentId" uuid REFERENCES payments ON DELETE CASCADE, "billId" uuid REFERENCES bills,
        "isPrimary" boolean NOT NULL DEFAULT false, PRIMARY KEY ("paymentId","billId")
      );
      CREATE UNIQUE INDEX uq_payment_primary_bill ON payment_bills ("paymentId") WHERE "isPrimary";
      CREATE INDEX idx_bill_primary_payments ON payment_bills ("billId") WHERE "isPrimary";
      INSERT INTO payment_bills SELECT id,"billId",true FROM payments WHERE "billId" IS NOT NULL;
      INSERT INTO payment_bills ("paymentId","billId") SELECT DISTINCT "paymentId","billId" FROM payment_allocations ON CONFLICT DO NOTHING;
      ALTER TABLE payment_allocations ADD CONSTRAINT fk_allocation_payment_bill FOREIGN KEY ("paymentId","billId")
        REFERENCES payment_bills ("paymentId","billId");
      CREATE VIEW primary_payment_bills AS SELECT "paymentId","billId" FROM payment_bills WHERE "isPrimary";
      CREATE FUNCTION register_allocation_bill() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        INSERT INTO payment_bills ("paymentId","billId") VALUES (NEW."paymentId",NEW."billId") ON CONFLICT DO NOTHING;
        RETURN NEW;
      END $$;
      CREATE TRIGGER register_allocation_bill BEFORE INSERT OR UPDATE OF "paymentId","billId" ON payment_allocations
        FOR EACH ROW EXECUTE FUNCTION register_allocation_bill();
      ALTER TABLE payments DROP COLUMN "billId";
    `);
    await runner.query(`
      LOCK TABLE bills, bill_statements IN ACCESS EXCLUSIVE MODE;
      CREATE TABLE bill_statement_items (
        "billId" uuid PRIMARY KEY REFERENCES bills ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
        "statementId" uuid NOT NULL REFERENCES bill_statements,
        "issuedAmount" numeric(12,2) NOT NULL
      );
      CREATE INDEX idx_statement_items_statement ON bill_statement_items ("statementId");
      INSERT INTO bill_statement_items SELECT id,"statementId","issuedAmount" FROM bills WHERE "statementId" IS NOT NULL;
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM bills WHERE "statementId" IS NULL AND "issuedAmount" IS NOT NULL) THEN
          RAISE EXCEPTION '费用明细的金额或出账关联不一致，请先核对历史账单';
        END IF;
      END $$;
      DROP TRIGGER issue_bill_statement ON bills;
      ALTER TABLE bills DROP COLUMN "statementId", DROP COLUMN "issuedAmount";
      CREATE FUNCTION protect_issued_item() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF TG_OP='INSERT' THEN
          IF NOT EXISTS (SELECT FROM bill_statements WHERE id=NEW."statementId" AND "issueTransaction"=txid_current()) THEN
            RAISE EXCEPTION '已出具账单不能追加费用';
          END IF;
          RETURN NEW;
        END IF;
        IF TG_OP='DELETE' AND NOT EXISTS (SELECT FROM bills WHERE id=OLD."billId") THEN RETURN OLD; END IF;
        RAISE EXCEPTION '已出具账单的费用及出账金额不能更改';
      END $$;
      CREATE TRIGGER protect_issued_item BEFORE INSERT OR UPDATE OR DELETE ON bill_statement_items
        FOR EACH ROW EXECUTE FUNCTION protect_issued_item();
      CREATE FUNCTION check_statement_lease() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF EXISTS (SELECT FROM bills b JOIN bill_statements s ON s.id=NEW."statementId"
          WHERE b.id=NEW."billId" AND b."leaseId"<>s."leaseId") THEN RAISE EXCEPTION '费用与账单的租约不一致'; END IF;
        RETURN NULL;
      END $$;
      CREATE CONSTRAINT TRIGGER check_statement_lease AFTER INSERT ON bill_statement_items
        DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_statement_lease();
      CREATE FUNCTION issue_statement_item(fee_id uuid, contract_id uuid, statement_id uuid, due_date date, amount numeric)
        RETURNS void LANGUAGE plpgsql AS $$
      BEGIN
        IF EXISTS (SELECT FROM bill_statement_items WHERE "billId"=fee_id) THEN RETURN; END IF;
        INSERT INTO bill_statements (id,"leaseId","dueDate") VALUES (statement_id,contract_id,due_date) ON CONFLICT (id) DO NOTHING;
        IF NOT EXISTS (SELECT FROM bill_statements WHERE id=statement_id AND "leaseId"=contract_id AND "issueTransaction"=txid_current()) THEN
          RAISE EXCEPTION '已出具账单或其他租约的账单不能追加费用';
        END IF;
        INSERT INTO bill_statement_items VALUES (fee_id,statement_id,amount);
      END $$;
      CREATE OR REPLACE FUNCTION issue_bill_statement() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.confirmation='CONFIRMED' AND NOT NEW."supersededByCheckout" THEN
          PERFORM issue_statement_item(NEW.id,NEW."leaseId",NEW.id,COALESCE(NEW."dueDate",NEW."billingCycleStart"),NEW."totalAmount");
        END IF;
        IF EXISTS (SELECT FROM bill_statement_items i JOIN bill_statements s ON s.id=i."statementId"
          WHERE i."billId"=NEW.id AND s."leaseId"<>NEW."leaseId") THEN RAISE EXCEPTION '费用与账单的租约不一致'; END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER issue_bill_statement AFTER INSERT OR UPDATE OF confirmation,"leaseId","totalAmount","supersededByCheckout" ON bills
        FOR EACH ROW EXECUTE FUNCTION issue_bill_statement();
      CREATE FUNCTION protect_issued_statement() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW."leaseId"<>OLD."leaseId" OR NEW."issueTransaction"<>OLD."issueTransaction" THEN RAISE EXCEPTION '已出具账单的归属和出账事务不能更改'; END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER protect_issued_statement BEFORE UPDATE OF "leaseId","issueTransaction" ON bill_statements
        FOR EACH ROW EXECUTE FUNCTION protect_issued_statement();
    `);
    await runner.query(`
      ALTER TABLE apartments ADD "roomCostShare" numeric(10,6) NOT NULL DEFAULT 1;
      DO $$ BEGIN IF EXISTS (SELECT FROM rooms GROUP BY "apartmentId" HAVING min("shareRatio")<>max("shareRatio")) THEN
        RAISE EXCEPTION '同一公寓存在不同房间分摊比例，请核对分摊规则'; END IF; END $$;
      UPDATE apartments a SET "roomCostShare"=r.ratio FROM (SELECT "apartmentId",min("shareRatio") ratio FROM rooms GROUP BY "apartmentId") r WHERE r."apartmentId"=a.id;
      DROP TRIGGER room_operating_day ON rooms;
      ALTER TABLE rooms DROP COLUMN "shareRatio";
      ${roomHistoryTrigger('(SELECT a."roomCostShare" FROM apartments a WHERE a.id=NEW."apartmentId")', false)}
      CREATE FUNCTION record_apartment_cost_share() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        INSERT INTO room_operating_history SELECT r.id,(now() AT TIME ZONE 'Asia/Shanghai')::date,
          CASE WHEN r."deletedAt" IS NOT NULL OR (r."importBatchId" IS NOT NULL AND r."managedAt" IS NULL)
          THEN 'EXITED' ELSE r.status::text END,r."handoverOn",NEW."roomCostShare" FROM rooms r WHERE r."apartmentId"=NEW.id
          ON CONFLICT ("roomId",since) DO UPDATE SET "shareRatio"=EXCLUDED."shareRatio";
        RETURN NEW;
      END $$;
      CREATE TRIGGER record_apartment_cost_share AFTER UPDATE OF "roomCostShare" ON apartments
        FOR EACH ROW WHEN (NEW."roomCostShare" IS DISTINCT FROM OLD."roomCostShare") EXECUTE FUNCTION record_apartment_cost_share();
    `);
    await runner.query(`
      CREATE TABLE meter_transitions (
        "readingId" uuid PRIMARY KEY REFERENCES meter_readings ON DELETE CASCADE, kind text NOT NULL CHECK(kind IN ('REPLACEMENT','RESET')),
        "oldFinalValue" numeric NOT NULL CHECK ("oldFinalValue">=0), "newInitialValue" numeric NOT NULL CHECK ("newInitialValue">=0), reason text NOT NULL
      );
      INSERT INTO meter_transitions SELECT id,transition->>'kind',(transition->>'oldFinalValue')::numeric,
        (transition->>'newInitialValue')::numeric,transition->>'reason' FROM meter_readings WHERE transition IS NOT NULL;
      DO $$ BEGIN IF EXISTS (SELECT FROM meter_readings r JOIN meter_transitions t ON t."readingId"=r.id
        WHERE r.transition<>(to_jsonb(t)-'readingId')) THEN RAISE EXCEPTION '换表或回零记录不能无损转换'; END IF; END $$;
      ALTER TABLE meter_readings DROP COLUMN transition;
    `);
    await runner.query(`
      CREATE TABLE lease_import_cutoffs (
        "batchId" uuid PRIMARY KEY REFERENCES import_batches, "cutoffDate" date NOT NULL
      );
      CREATE TABLE lease_import_handovers (
        "leaseId" uuid PRIMARY KEY REFERENCES leases ON DELETE CASCADE, "batchId" uuid NOT NULL REFERENCES lease_import_cutoffs,
        revision int, "revokedAt" text, "termType" text, occupancy text,
        "rentKnown" boolean, "cycleKnown" boolean, "waterPriceKnown" boolean, "powerPriceKnown" boolean,
        "depositKnown" boolean, "keyDepositKnown" boolean, "openingKeyHolding" integer, "openingKeyDepositId" uuid REFERENCES deposits,
        "rentFrom" date, "waterReadingId" uuid REFERENCES meter_readings, "powerReadingId" uuid REFERENCES meter_readings,
        "waterBillingMode" text CHECK ("waterBillingMode" IN ('METERED','FIXED','INCLUDED')),
        "powerBillingMode" text CHECK ("powerBillingMode" IN ('METERED','FIXED','INCLUDED')),
        "managementStatus" text CHECK ("managementStatus" IN ('MANAGED','STAGED')), "managedAt" text
      );
      CREATE INDEX idx_lease_handover_batch ON lease_import_handovers ("batchId");
      CREATE VIEW lease_import_details AS SELECT h."leaseId",
        (to_jsonb(h)-'leaseId'-'revision'-'revokedAt'-'openingKeyDepositId'
        ||jsonb_strip_nulls(jsonb_build_object('revision',h.revision,'revokedAt',h."revokedAt",'openingKeyDepositId',h."openingKeyDepositId"))
        ||jsonb_build_object('leaseRef',l.ref,'sourceName',b."fileName",'cutoffDate',c."cutoffDate")) AS details
        FROM lease_import_handovers h JOIN leases l ON l.id=h."leaseId"
        JOIN lease_import_cutoffs c ON c."batchId"=h."batchId" JOIN import_batches b ON b.id=c."batchId";
      CREATE FUNCTION save_lease_import_handover(lease_id uuid, handover jsonb) RETURNS void LANGUAGE plpgsql AS $$
      DECLARE batch_id uuid := (handover->>'batchId')::uuid;
      BEGIN
        PERFORM 1 FROM leases WHERE id=lease_id FOR UPDATE;
        DELETE FROM lease_import_handovers WHERE "leaseId"=lease_id;
        IF handover IS NULL THEN RETURN; END IF;
        INSERT INTO lease_import_cutoffs VALUES (batch_id,(handover->>'cutoffDate')::date) ON CONFLICT DO NOTHING;
        INSERT INTO lease_import_handovers SELECT * FROM jsonb_populate_record(NULL::lease_import_handovers,
          handover||jsonb_build_object('leaseId',lease_id));
        IF jsonb_strip_nulls(handover) IS DISTINCT FROM (SELECT jsonb_strip_nulls(details) FROM lease_import_details WHERE "leaseId"=lease_id) THEN
          RAISE EXCEPTION '租约 % 的迁入资料与批次、编号或字段定义不一致',lease_id;
        END IF;
      END $$;
      SELECT save_lease_import_handover(id,"importHandover") FROM leases WHERE "importHandover" IS NOT NULL;
      ALTER TABLE leases DROP COLUMN "importHandover";

    `);
    await runner.query(`
      CREATE TABLE lease_checkout_plans (
        "leaseId" uuid PRIMARY KEY REFERENCES leases ON DELETE CASCADE, "terminateDate" date NOT NULL,
        "terminationReason" text, inspection jsonb
      );
      INSERT INTO lease_checkout_plans
        SELECT id,("checkoutPlan"->>'terminateDate')::date,"checkoutPlan"->>'terminationReason',"checkoutPlan"->'inspection'
        FROM leases WHERE "checkoutPlan" IS NOT NULL;
      DO $$ BEGIN IF EXISTS (SELECT FROM leases l JOIN lease_checkout_plans p ON p."leaseId"=l.id
        WHERE jsonb_strip_nulls(l."checkoutPlan")<>jsonb_strip_nulls(to_jsonb(p)-'leaseId')) THEN
        RAISE EXCEPTION '退租意向内容不能无损转换'; END IF; END $$;
      ALTER TABLE leases DROP COLUMN "checkoutPlan";
    `);
    await runner.query(`
      CREATE TABLE cash_request_statements (
        "requestId" uuid REFERENCES cash_request_ids ON DELETE CASCADE,
        position integer CHECK (position > 0), "statementId" uuid NOT NULL REFERENCES bill_statements,
        PRIMARY KEY ("requestId",position), UNIQUE ("requestId","statementId")
      );
      INSERT INTO cash_request_statements
        SELECT r."requestId",v.position,v.id::uuid FROM cash_request_ids r
        CROSS JOIN LATERAL unnest(string_to_array(r."targetId",',')) WITH ORDINALITY v(id,position)
        WHERE r.kind='statement-payment';
      DO $$ BEGIN IF EXISTS (SELECT FROM cash_request_ids r WHERE kind='statement-payment'
        AND NOT EXISTS (SELECT FROM cash_request_statements s WHERE s."requestId"=r."requestId")) THEN
        RAISE EXCEPTION '收款请求缺少目标账单'; END IF; END $$;
      ALTER TABLE cash_request_ids ALTER "targetId" DROP NOT NULL;
      UPDATE cash_request_ids SET "targetId"=NULL WHERE kind='statement-payment';
      ALTER TABLE cash_request_ids ADD CONSTRAINT chk_cash_request_target CHECK ((kind='statement-payment')=("targetId" IS NULL));
    `);
    await runner.query(`
      CREATE TABLE role_permissions (
        "roleId" uuid REFERENCES roles ON DELETE CASCADE,
        permission text NOT NULL,
        position integer NOT NULL CHECK (position > 0),
        PRIMARY KEY ("roleId", permission), UNIQUE ("roleId", position)
      );
      INSERT INTO role_permissions
        SELECT r.id, p.permission, p.position FROM roles r
        CROSS JOIN LATERAL unnest(r.permissions) WITH ORDINALITY p(permission, position);
      CREATE TABLE room_furnishings (
        "roomId" uuid REFERENCES rooms ON DELETE CASCADE,
        position integer CHECK (position > 0), name text NOT NULL,
        PRIMARY KEY ("roomId", position)
      );
      INSERT INTO room_furnishings
        SELECT r.id, f.position, f.name FROM rooms r
        CROSS JOIN LATERAL unnest(r.furnishings) WITH ORDINALITY f(name, position);
      CREATE TABLE master_lease_escalations (
        "masterLeaseId" uuid REFERENCES master_leases ON DELETE CASCADE,
        position integer CHECK (position > 0), "startCycle" integer NOT NULL CHECK ("startCycle" >= 1),
        type text NOT NULL CHECK (type IN ('RATE','AMOUNT')), value numeric NOT NULL CHECK (value >= 0),
        PRIMARY KEY ("masterLeaseId", position)
      );
      INSERT INTO master_lease_escalations
        SELECT m.id, e.position, (e.item->>'startCycle')::integer, e.item->>'type', (e.item->>'value')::numeric
        FROM master_leases m CROSS JOIN LATERAL jsonb_array_elements(m.escalations) WITH ORDINALITY e(item, position);
      CREATE TABLE checkout_extra_fees (
        "checkoutId" uuid REFERENCES checkouts ON DELETE CASCADE, position integer CHECK (position > 0),
        name text NOT NULL, amount numeric NOT NULL CHECK (amount > 0), note text,
        PRIMARY KEY ("checkoutId", position)
      );
      INSERT INTO checkout_extra_fees
        SELECT c.id, f.position, f.item->>'name', (f.item->>'amount')::numeric, f.item->>'note'
        FROM checkouts c CROSS JOIN LATERAL jsonb_array_elements(c."extraFees") WITH ORDINALITY f(item, position);
      CREATE TABLE checkout_settlement_bills (
        "billId" uuid PRIMARY KEY REFERENCES bills, "checkoutId" uuid NOT NULL REFERENCES checkouts ON DELETE CASCADE,
        position integer NOT NULL CHECK (position > 0), UNIQUE ("checkoutId", position)
      );
      INSERT INTO checkout_settlement_bills
        SELECT b.id, c.id, b.position FROM checkouts c
        CROSS JOIN LATERAL unnest(c."settlementBillIds") WITH ORDINALITY b(id, position);

      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM master_leases m WHERE m.escalations IS DISTINCT FROM
          COALESCE((SELECT jsonb_agg(jsonb_build_object('startCycle', e."startCycle", 'type', e.type, 'value', e.value)
          ORDER BY e.position) FROM master_lease_escalations e WHERE e."masterLeaseId"=m.id), '[]')) THEN
          RAISE EXCEPTION '承包合同递增条款不能无损转换';
        END IF;
        IF EXISTS (SELECT 1 FROM checkouts c CROSS JOIN LATERAL jsonb_array_elements(c."extraFees") WITH ORDINALITY x(item, position)
          JOIN checkout_extra_fees f ON f."checkoutId"=c.id AND f.position=x.position
          WHERE jsonb_strip_nulls(x.item) IS DISTINCT FROM jsonb_strip_nulls(jsonb_build_object('name',f.name,'amount',f.amount,'note',f.note))) THEN
          RAISE EXCEPTION '验收单额外费用不能无损转换';
        END IF;
        IF EXISTS (SELECT 1 FROM settlements s JOIN checkouts c ON c.id=s."checkoutId"
          WHERE (s."leaseId" IS NOT NULL AND s."leaseId"::uuid IS DISTINCT FROM c."leaseId")
             OR (s."masterLeaseId" IS NOT NULL AND s."masterLeaseId"::uuid IS DISTINCT FROM c."masterLeaseId")) THEN
          RAISE EXCEPTION '结算单与验收单的合同归属冲突';
        END IF;
        IF EXISTS (SELECT 1 FROM meters WHERE (scope='ROOM') IS DISTINCT FROM ("roomId" IS NOT NULL)) THEN
          RAISE EXCEPTION '表计范围与归属冲突';
        END IF;
        IF EXISTS (SELECT 1 FROM lease_contracts WHERE size <> octet_length(data)) THEN
          RAISE EXCEPTION '合同附件长度与原件不符';
        END IF;
      END $$;
      ALTER TABLE checkouts ADD CONSTRAINT chk_checkout_contract CHECK (num_nonnulls("leaseId","masterLeaseId")=1);
      ALTER TABLE meters ADD CONSTRAINT chk_meter_owner CHECK (num_nonnulls("roomId","apartmentId")=1);
      ALTER TABLE roles DROP COLUMN permissions;
      ALTER TABLE rooms DROP COLUMN furnishings;
      ALTER TABLE master_leases DROP COLUMN escalations;
      ALTER TABLE checkouts DROP COLUMN "extraFees", DROP COLUMN "settlementBillIds";
      DROP TRIGGER normalize_optional_text ON settlements;
      ALTER TABLE settlements DROP CONSTRAINT chk_optional_text_nonblank;
      ALTER TABLE settlements DROP COLUMN "leaseId", DROP COLUMN "masterLeaseId";
      ${optionalTextRules('settlements', settlementText)}
      ALTER TABLE lease_contracts DROP COLUMN size;
      ALTER TABLE meters DROP COLUMN scope;
      CREATE UNIQUE INDEX uq_meters_room_type ON meters ("roomId",type) WHERE "deletedAt" IS NULL AND "roomId" IS NOT NULL;
      CREATE UNIQUE INDEX uq_meters_apartment_type ON meters ("apartmentId",type) WHERE "deletedAt" IS NULL AND "apartmentId" IS NOT NULL;
    `);
    await runner.query(`
      CREATE UNIQUE INDEX uq_current_checkout_settlement ON settlements ("checkoutId") WHERE status <> 'VOID';
      ALTER TABLE landlord_deposits ADD CONSTRAINT uq_landlord_deposit_contract UNIQUE ("masterLeaseId");
      ALTER TABLE master_leases ADD CONSTRAINT uq_master_lease_apartment UNIQUE (id,"apartmentId");
      DROP TRIGGER normalize_optional_text ON apartments;
      ALTER TABLE apartments DROP CONSTRAINT chk_optional_text_nonblank;
      ALTER TABLE apartments ALTER COLUMN "currentMasterLeaseId" TYPE uuid USING "currentMasterLeaseId"::uuid;
      ${optionalTextRules('apartments', ['code'])}
      ALTER TABLE apartments ADD CONSTRAINT fk_apartment_current_contract FOREIGN KEY ("currentMasterLeaseId",id)
        REFERENCES master_leases (id,"apartmentId");
      CREATE INDEX idx_lease_master_contract ON leases ("masterLeaseId");
      CREATE INDEX idx_payment_bills_bill ON payment_bills ("billId");
    `);
    for (const rule of ownershipRules)
      await runner.query(enforceOwnership(rule));
  }

  /** 还原旧版的数组、合同归属和附件字段，允许停机回退。 */
  async down(runner: QueryRunner) {
    for (const { constraint, links, left, right } of ownershipRules) {
      await runner.query(`DROP TRIGGER ${constraint} ON ${links};
        DROP TRIGGER ${constraint} ON ${left}; DROP TRIGGER ${constraint} ON ${right};
        DROP FUNCTION ${constraint}();`);
    }
    await runner.query(`
      DROP INDEX idx_lease_master_contract,idx_payment_bills_bill;
      ALTER TABLE apartments DROP CONSTRAINT fk_apartment_current_contract;
      ALTER TABLE master_leases DROP CONSTRAINT uq_master_lease_apartment;
      DROP TRIGGER normalize_optional_text ON apartments;
      ALTER TABLE apartments DROP CONSTRAINT chk_optional_text_nonblank;
      ALTER TABLE apartments ALTER COLUMN "currentMasterLeaseId" TYPE varchar USING "currentMasterLeaseId"::text;
      ${optionalTextRules('apartments', ['currentMasterLeaseId', 'code'])}
      ALTER TABLE landlord_deposits DROP CONSTRAINT uq_landlord_deposit_contract;
      DROP INDEX uq_current_checkout_settlement;
    `);
    await runner.query(`
      ALTER TABLE expenses DROP CONSTRAINT "CHK_expense_source";
      UPDATE expenses e SET "apartmentId"=m."apartmentId" FROM master_leases m
        WHERE e."masterLeaseId"=m.id AND (e.source='MANUAL' OR e."openingSourceId" IS NOT NULL);
      ALTER TABLE expenses ADD CONSTRAINT "CHK_expense_source" CHECK (
        (source IN ('CONTRACT','DEPOSIT') AND "masterLeaseId" IS NOT NULL) OR
        (source='MANUAL' AND "apartmentId" IS NOT NULL AND "expenseCategory" IS NOT NULL AND "occurredDate" IS NOT NULL));
      ALTER TABLE master_lease_termination_task_steps DROP CONSTRAINT uq_termination_step_lease,
        ADD "stepKey" varchar, ADD "stepType" master_lease_termination_task_steps_type_enum;
      UPDATE master_lease_termination_task_steps SET "stepKey"=COALESCE('lease:'||"leaseId"::text,'master-lease'),
        "stepType"=(CASE WHEN "leaseId" IS NULL THEN 'MASTER_LEASE' ELSE 'LEASE' END)::master_lease_termination_task_steps_type_enum;
      ALTER TABLE master_lease_termination_task_steps ALTER "stepKey" SET NOT NULL, ALTER "stepType" SET NOT NULL;
      CREATE UNIQUE INDEX "IDX_master_lease_termination_steps_task_key" ON master_lease_termination_task_steps ("taskId","stepKey");

    `);
    await runner.query(`
      ALTER TABLE meter_readings ADD transition jsonb;
      UPDATE meter_readings r SET transition=to_jsonb(t)-'readingId' FROM meter_transitions t WHERE t."readingId"=r.id;
      DROP TABLE meter_transitions;
      DROP TRIGGER room_operating_day ON rooms;
      DROP TRIGGER record_apartment_cost_share ON apartments;
      DROP FUNCTION record_apartment_cost_share();
      ALTER TABLE rooms ADD "shareRatio" numeric(10,6) NOT NULL DEFAULT 1;
      UPDATE rooms r SET "shareRatio"=a."roomCostShare" FROM apartments a WHERE r."apartmentId"=a.id;
      ALTER TABLE apartments DROP COLUMN "roomCostShare";
      ${roomHistoryTrigger('NEW."shareRatio"', true)}
    `);
    await runner.query(`
      ALTER TABLE leases ADD "importHandover" jsonb, ADD "checkoutPlan" jsonb;
      UPDATE leases l SET "importHandover"=d.details FROM lease_import_details d WHERE l.id=d."leaseId";
      UPDATE leases l SET "checkoutPlan"=jsonb_strip_nulls(to_jsonb(p)-'leaseId') FROM lease_checkout_plans p WHERE p."leaseId"=l.id;
      DROP VIEW lease_import_details;
      DROP FUNCTION save_lease_import_handover(uuid,jsonb);
      DROP TABLE lease_checkout_plans,lease_import_handovers,lease_import_cutoffs;
    `);
    await runner.query(`
      ALTER TABLE cash_request_ids DROP CONSTRAINT chk_cash_request_target;
      UPDATE cash_request_ids r SET "targetId"=(SELECT string_agg(s."statementId"::text,',' ORDER BY position)
        FROM cash_request_statements s WHERE s."requestId"=r."requestId") WHERE r.kind='statement-payment';
      ALTER TABLE cash_request_ids ALTER "targetId" SET NOT NULL;
      DROP TABLE cash_request_statements;
      ALTER TABLE payments ADD "billId" uuid REFERENCES bills(id);
      UPDATE payments p SET "billId"=b."billId" FROM primary_payment_bills b WHERE b."paymentId"=p.id;
      CREATE INDEX "IDX_80e55cfa5110e4d299b3a8b950" ON payments ("billId","paidAt");
      DROP VIEW primary_payment_bills;
      DROP TRIGGER register_allocation_bill ON payment_allocations;
      DROP FUNCTION register_allocation_bill();
      ALTER TABLE payment_allocations DROP CONSTRAINT fk_allocation_payment_bill;
      DROP TABLE payment_bills;

    `);
    await runner.query(`
      DROP TRIGGER issue_bill_statement ON bills;
      DROP TRIGGER protect_issued_statement ON bill_statements;
      DROP FUNCTION protect_issued_statement();
      DROP FUNCTION issue_statement_item(uuid,uuid,uuid,date,numeric);
      ALTER TABLE bills ADD "statementId" uuid, ADD "issuedAmount" numeric(12,2);
      UPDATE bills b SET "statementId"=i."statementId","issuedAmount"=i."issuedAmount" FROM bill_statement_items i WHERE i."billId"=b.id;
      ALTER TABLE bills ADD FOREIGN KEY ("statementId","leaseId") REFERENCES bill_statements(id,"leaseId");
      CREATE INDEX idx_bills_statement ON bills ("statementId");
      DROP TABLE bill_statement_items;
      DROP FUNCTION protect_issued_item(),check_statement_lease();
      CREATE OR REPLACE FUNCTION issue_bill_statement() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF TG_OP = 'UPDATE' AND OLD."statementId" IS NOT NULL THEN
          NEW."statementId" := OLD."statementId";
          NEW."issuedAmount" := OLD."issuedAmount";
          RETURN NEW;
        END IF;
        IF NEW.confirmation = 'CONFIRMED' AND NOT NEW."supersededByCheckout" THEN
          NEW."statementId" := COALESCE(NEW."statementId", NEW.id);
          INSERT INTO bill_statements (id, "leaseId", "dueDate")
            VALUES (NEW."statementId", NEW."leaseId", COALESCE(NEW."dueDate",NEW."billingCycleStart")) ON CONFLICT (id) DO NOTHING;
          IF NOT EXISTS (SELECT 1 FROM bill_statements WHERE id = NEW."statementId"
            AND "issueTransaction" = txid_current()) THEN
            RAISE EXCEPTION '已出具账单不能追加费用';
          END IF;
          NEW."issuedAmount" := NEW."totalAmount";
        ELSE
          NEW."statementId" := NULL;
          NEW."issuedAmount" := NULL;
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER issue_bill_statement BEFORE INSERT OR UPDATE ON bills
        FOR EACH ROW EXECUTE FUNCTION issue_bill_statement();
    `);
    await runner.query(`
      ALTER TABLE roles ADD permissions text[] NOT NULL DEFAULT '{}';
      UPDATE roles r SET permissions=ARRAY(SELECT permission FROM role_permissions WHERE "roleId"=r.id ORDER BY position);
      ALTER TABLE roles ALTER permissions DROP DEFAULT;
      ALTER TABLE rooms ADD furnishings text[] NOT NULL DEFAULT '{}';
      UPDATE rooms r SET furnishings=ARRAY(SELECT name FROM room_furnishings WHERE "roomId"=r.id ORDER BY position);
      ALTER TABLE master_leases ADD escalations jsonb NOT NULL DEFAULT '[]';
      UPDATE master_leases m SET escalations=COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'startCycle',e."startCycle",'type',e.type,'value',e.value) ORDER BY position)
        FROM master_lease_escalations e WHERE e."masterLeaseId"=m.id),'[]');
      ALTER TABLE checkouts ADD "extraFees" jsonb NOT NULL DEFAULT '[]', ADD "settlementBillIds" uuid[] NOT NULL DEFAULT '{}';
      UPDATE checkouts c SET "extraFees"=COALESCE((SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'name',name,'amount',amount,'note',note)) ORDER BY position) FROM checkout_extra_fees WHERE "checkoutId"=c.id),'[]'),
        "settlementBillIds"=ARRAY(SELECT "billId" FROM checkout_settlement_bills WHERE "checkoutId"=c.id ORDER BY position);
      DROP TRIGGER normalize_optional_text ON settlements;
      ALTER TABLE settlements DROP CONSTRAINT chk_optional_text_nonblank;
      ALTER TABLE settlements ADD "leaseId" varchar, ADD "masterLeaseId" varchar;
      UPDATE settlements s SET "leaseId"=c."leaseId", "masterLeaseId"=c."masterLeaseId" FROM checkouts c WHERE c.id=s."checkoutId";
      ${optionalTextRules('settlements', [...settlementText, 'leaseId', 'masterLeaseId'])}
      ALTER TABLE lease_contracts ADD size integer;
      UPDATE lease_contracts SET size=octet_length(data);
      ALTER TABLE lease_contracts ALTER size SET NOT NULL;
      ALTER TABLE meters ADD scope meters_scope_enum;
      UPDATE meters SET scope=CASE WHEN "roomId" IS NULL THEN 'APARTMENT' ELSE 'ROOM' END::meters_scope_enum;
      ALTER TABLE meters ALTER scope SET NOT NULL, DROP CONSTRAINT chk_meter_owner;
      ALTER TABLE checkouts DROP CONSTRAINT chk_checkout_contract;
      DROP INDEX uq_meters_room_type, uq_meters_apartment_type;
      CREATE UNIQUE INDEX uq_meters_room_type ON meters (scope,type,"roomId") WHERE scope='ROOM' AND "deletedAt" IS NULL;
      CREATE UNIQUE INDEX uq_meters_apartment_type ON meters (scope,type,"apartmentId") WHERE scope='APARTMENT' AND "deletedAt" IS NULL;
      DROP TABLE checkout_settlement_bills, checkout_extra_fees, master_lease_escalations, room_furnishings, role_permissions;
    `);
  }
}
