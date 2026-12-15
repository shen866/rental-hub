import type { EntityManager } from 'typeorm';

export const businessTables = [
  'apartment_management',
  'apartments',
  'bill_audits',
  'bill_refunds',
  'bill_statement_items',
  'bill_statements',
  'billing_attempts',
  'bills',
  'bookings',
  'cash_request_ids',
  'cash_request_statements',
  'checkout_deposit_snapshots',
  'checkout_extra_fees',
  'checkout_settlement_bills',
  'checkouts',
  'deposit_transactions',
  'deposits',
  'disbursements',
  'expense_audits',
  'expense_items',
  'expenses',
  'fee_types',
  'import_batches',
  'import_plan_templates',
  'investment_scenarios',
  'key_records',
  'landlord_deposit_transactions',
  'landlord_deposits',
  'landlords',
  'lease_amendments',
  'lease_charges',
  'lease_checkout_plans',
  'lease_contracts',
  'lease_fees',
  'lease_import_cutoffs',
  'lease_import_handovers',
  'lease_transfer_plans',
  'leases',
  'maintenance_work_orders',
  'management_handovers',
  'master_lease_escalations',
  'master_lease_termination_task_steps',
  'master_lease_termination_tasks',
  'master_leases',
  'meter_readings',
  'meter_transitions',
  'meters',
  'outbox_events',
  'payment_allocations',
  'payment_bills',
  'payment_refunds',
  'payments',
  'room_furnishings',
  'room_operating_history',
  'rooms',
  'settlements',
  'tenants',
  'utility_statements',
  'work_order_rooms',
];
export const relations = [
  ['apartment_management', 'apartmentId', 'apartments'],
  ['apartment_management', 'lastEndedMasterLeaseId', 'master_leases'],
  ['bill_statement_items', 'billId', 'bills'],
  ['bill_statement_items', 'statementId', 'bill_statements'],
  ['bill_statements', 'leaseId', 'leases'],
  ['bills', 'leaseId', 'leases'],
  ['bookings', 'roomId', 'rooms'],
  ['bookings', 'paymentId', 'payments'],
  ['cash_request_statements', 'statementId', 'bill_statements'],
  ['checkout_deposit_snapshots', 'checkoutId', 'checkouts'],
  ['checkout_extra_fees', 'checkoutId', 'checkouts'],
  ['checkout_settlement_bills', 'billId', 'bills'],
  ['checkout_settlement_bills', 'checkoutId', 'checkouts'],
  ['checkouts', 'masterLeaseId', 'master_leases'],
  ['checkouts', 'leaseId', 'leases'],
  ['deposit_transactions', 'depositId', 'deposits'],
  ['deposits', 'leaseId', 'leases'],
  ['disbursements', 'reversalOfId', 'disbursements'],
  ['disbursements', 'expenseId', 'expenses'],
  ['expense_items', 'expenseId', 'expenses'],
  ['expenses', 'masterLeaseId', 'master_leases'],
  ['expenses', 'apartmentId', 'apartments'],
  ['expenses', 'sourceWorkOrderId', 'maintenance_work_orders'],
  ['expenses', 'adjustsExpenseId', 'expenses'],
  ['key_records', 'billId', 'bills'],
  ['key_records', 'depositId', 'deposits'],
  ['key_records', 'leaseId', 'leases'],
  ['landlord_deposit_transactions', 'landlordDepositId', 'landlord_deposits'],
  ['landlord_deposits', 'masterLeaseId', 'master_leases'],
  ['lease_amendments', 'leaseId', 'leases'],
  ['lease_charges', 'leaseId', 'leases'],
  ['lease_checkout_plans', 'leaseId', 'leases'],
  ['lease_contracts', 'leaseId', 'leases'],
  ['lease_fees', 'leaseId', 'leases'],
  ['lease_fees', 'feeTypeId', 'fee_types'],
  ['lease_import_cutoffs', 'batchId', 'import_batches'],
  ['lease_import_handovers', 'leaseId', 'leases'],
  ['lease_import_handovers', 'openingKeyDepositId', 'deposits'],
  ['lease_import_handovers', 'waterReadingId', 'meter_readings'],
  ['lease_import_handovers', 'powerReadingId', 'meter_readings'],
  ['lease_transfer_plans', 'leaseId', 'leases'],
  ['lease_transfer_plans', 'targetRoomId', 'rooms'],
  ['leases', 'tenantId', 'tenants'],
  ['leases', 'roomId', 'rooms'],
  ['leases', 'masterLeaseId', 'master_leases'],
  ['leases', 'transferFromLeaseId', 'leases'],
  ['leases', 'renewedFromLeaseId', 'leases'],
  ['maintenance_work_orders', 'apartmentId', 'apartments'],
  ['management_handovers', 'masterLeaseId', 'master_leases'],
  ['master_lease_escalations', 'masterLeaseId', 'master_leases'],
  [
    'master_lease_termination_task_steps',
    'taskId',
    'master_lease_termination_tasks',
  ],
  ['master_leases', 'landlordId', 'landlords'],
  ['master_leases', 'apartmentId', 'apartments'],
  ['meter_readings', 'leaseId', 'leases'],
  ['meter_readings', 'meterId', 'meters'],
  ['meter_transitions', 'readingId', 'meter_readings'],
  ['meters', 'apartmentId', 'apartments'],
  ['meters', 'roomId', 'rooms'],
  ['payment_allocations', 'billId', 'bills'],
  ['payment_allocations', 'paymentId', 'payments'],
  ['payment_allocations', 'refundId', 'payment_refunds'],
  ['payment_bills', 'paymentId', 'payments'],
  ['payment_bills', 'billId', 'bills'],
  ['payment_refunds', 'paymentId', 'payments'],
  ['payments', 'reversalOfId', 'payments'],
  ['payments', 'leaseId', 'leases'],
  ['room_furnishings', 'roomId', 'rooms'],
  ['rooms', 'apartmentId', 'apartments'],
  ['settlements', 'checkoutId', 'checkouts'],
  ['utility_statements', 'expenseId', 'expenses'],
  ['work_order_rooms', 'roomId', 'rooms'],
  ['work_order_rooms', 'workOrderId', 'maintenance_work_orders'],
  ['apartment_management', 'currentMasterLeaseId', 'master_leases'],
  ['room_operating_history', 'roomId', 'rooms'],
  ['meter_readings', 'masterLeaseId', 'master_leases'],
  ['bill_audits', 'billId', 'bills'],
  ['bill_refunds', 'billId', 'bills'],
  ['bill_refunds', 'auditId', 'bill_audits'],
  ['expense_audits', 'expenseId', 'expenses'],
  ['deposits', 'billId', 'bills'],
  ['deposit_transactions', 'paymentId', 'payments'],
  ['deposit_transactions', 'checkoutId', 'checkouts'],
  ['landlord_deposit_transactions', 'disbursementId', 'disbursements'],
  ['leases', 'managementHandoverId', 'master_leases'],
  ['bills', 'adjustsBillId', 'bills'],
  ['bills', 'adjustmentCheckoutId', 'checkouts'],
  ['payments', 'refundId', 'payment_refunds'],
  ['payments', 'reversedById', 'payments'],
  ['disbursements', 'reversedById', 'disbursements'],
  ['key_records', 'checkoutId', 'checkouts'],
  ['master_lease_termination_tasks', 'masterLeaseId', 'master_leases'],
  ['master_lease_termination_task_steps', 'leaseId', 'leases'],
  ['master_lease_termination_task_steps', 'checkoutId', 'checkouts'],
  ['lease_import_handovers', 'batchId', 'import_batches'],
];
const current = "NULLIF(current_setting('app.apartment_id',true),'')::uuid";

/** 独立库启用时才收紧约束，普通版本升级不改变原单组织写入语义。 */
export async function enforceBusinessScope(manager: EntityManager) {
  const statements: string[] = [];
  for (const table of businessTables) {
    statements.push(`ALTER TABLE ${table} ALTER COLUMN "scopeId" SET NOT NULL, ALTER COLUMN "scopeId" SET DEFAULT ${current}, ENABLE ROW LEVEL SECURITY;
 DROP POLICY IF EXISTS current_apartment ON ${table};
 CREATE POLICY current_apartment ON ${table} USING ("scopeId"=${current}) WITH CHECK ("scopeId"=${current});
 CREATE INDEX ON ${table} ("scopeId");
 ALTER TABLE ${table} ADD FOREIGN KEY ("scopeId") REFERENCES apartments(id) DEFERRABLE INITIALLY DEFERRED;`);
  }
  for (const parent of new Set(relations.map((r) => r[2])))
    statements.push(`ALTER TABLE ${parent} ADD UNIQUE ("scopeId",id);`);
  const types = await manager.query<{ t: string; c: string }[]>(
    "SELECT table_name t,column_name c FROM information_schema.columns WHERE table_schema='public' AND data_type<>'uuid'",
  );
  for (const [table, source, parent] of relations) {
    const cast = types.some((r) => r.t === table && r.c === source);
    const column = cast ? 'scope_' + source : source;
    if (cast)
      statements.push(
        `ALTER TABLE ${table} ADD COLUMN "${column}" uuid GENERATED ALWAYS AS ("${source}"::uuid) STORED;`,
      );
    statements.push(
      `ALTER TABLE ${table} ADD FOREIGN KEY ("scopeId","${column}") REFERENCES ${parent}("scopeId",id) DEFERRABLE INITIALLY DEFERRED;`,
    );
  }
  await manager.query(statements.join('\n'));
  await manager.query(`
 DROP TRIGGER IF EXISTS owner_retained ON users;
 ALTER TABLE apartments ADD CHECK (id="scopeId");
 CREATE OR REPLACE FUNCTION save_lease_import_handover(lease_id uuid, handover jsonb) RETURNS void LANGUAGE plpgsql AS $$
      DECLARE batch_id uuid := (handover->>'batchId')::uuid;
      BEGIN
        PERFORM 1 FROM leases WHERE id=lease_id FOR UPDATE;
        DELETE FROM lease_import_handovers WHERE "leaseId"=lease_id;
        IF handover IS NULL THEN RETURN; END IF;
        INSERT INTO lease_import_cutoffs VALUES (batch_id,(handover->>'cutoffDate')::date) ON CONFLICT DO NOTHING;
        INSERT INTO lease_import_handovers SELECT * FROM jsonb_populate_record(NULL::lease_import_handovers,
          handover||jsonb_build_object('leaseId',lease_id,'scopeId',${current}));
        IF jsonb_strip_nulls(handover) IS DISTINCT FROM (SELECT jsonb_strip_nulls(details) FROM lease_import_details WHERE "leaseId"=lease_id) THEN
          RAISE EXCEPTION '租约 % 的迁入资料与批次、编号或字段定义不一致',lease_id;
        END IF;
      END $$;
 ALTER VIEW lease_import_details SET (security_invoker=true);
 ALTER VIEW primary_payment_bills SET (security_invoker=true);
 ALTER TABLE cash_request_statements DROP CONSTRAINT "cash_request_statements_requestId_fkey", DROP CONSTRAINT cash_request_statements_pkey, DROP CONSTRAINT "cash_request_statements_requestId_statementId_key";
 ALTER TABLE cash_request_ids DROP CONSTRAINT cash_request_ids_pkey, ADD PRIMARY KEY ("scopeId","requestId");
 ALTER TABLE cash_request_statements ADD PRIMARY KEY ("scopeId","requestId",position), ADD UNIQUE ("scopeId","requestId","statementId"), ADD FOREIGN KEY ("scopeId","requestId") REFERENCES cash_request_ids ON DELETE CASCADE;
 -- 表格按去空白、大小写无关的编号匹配，重复旧编号须先核定。
 DROP INDEX uq_apartments_code;
 CREATE UNIQUE INDEX uq_apartments_code ON apartments (lower(btrim(code))) WHERE code IS NOT NULL AND "deletedAt" IS NULL;
 DROP INDEX IF EXISTS "UQ_landlords_active_phone";
 CREATE UNIQUE INDEX "UQ_landlords_active_phone" ON landlords ("scopeId",phone) WHERE phone IS NOT NULL AND "deletedAt" IS NULL;
 DROP INDEX IF EXISTS uq_fee_types_name;
 CREATE UNIQUE INDEX uq_fee_types_name ON fee_types ("scopeId",name) WHERE "deletedAt" IS NULL;
 DROP INDEX uq_bills_ref;
 CREATE UNIQUE INDEX uq_bills_ref ON bills ("scopeId",ref) WHERE "deletedAt" IS NULL;
 DROP INDEX uq_leases_ref;
 CREATE UNIQUE INDEX uq_leases_ref ON leases ("scopeId",ref) WHERE "deletedAt" IS NULL;
 DROP INDEX uq_payments_transaction;
 CREATE UNIQUE INDEX uq_payments_transaction ON payments ("scopeId","transactionId") WHERE "transactionId" IS NOT NULL;
 DROP INDEX uq_payment_refunds_request;
 CREATE UNIQUE INDEX uq_payment_refunds_request ON payment_refunds ("scopeId","requestId");
 ALTER TABLE import_plan_templates DROP CONSTRAINT import_plan_templates_pkey, ADD PRIMARY KEY ("scopeId",operator,signature);
 `);
}

/** 旧隔离快照只在首次补表时沿用原请求主键，后续准备不得将新主键变成重放凭证。 */
export async function prepareScopedOperations(manager: EntityManager) {
  const [state] = await manager.query<{ mapped: boolean }[]>(
    "SELECT to_regclass('public.apartment_request_records') IS NOT NULL AS mapped",
  );
  if (!state.mapped)
    await manager.query(` CREATE TABLE apartment_request_records (
   "scopeId" uuid NOT NULL DEFAULT ${current} REFERENCES apartments(id),
   kind text NOT NULL, "requestId" uuid NOT NULL, "recordId" uuid NOT NULL DEFAULT gen_random_uuid(),
   PRIMARY KEY ("scopeId",kind,"requestId"), UNIQUE ("scopeId",kind,"recordId")
 );
 INSERT INTO apartment_request_records
   SELECT "scopeId",'bookings',id,id FROM bookings
   UNION ALL SELECT "scopeId",'bills',id,id FROM bills
   UNION ALL SELECT "scopeId",'key_records',id,id FROM key_records;
 ALTER TABLE apartment_request_records ENABLE ROW LEVEL SECURITY;
 CREATE POLICY current_apartment ON apartment_request_records USING ("scopeId"=${current}) WITH CHECK ("scopeId"=${current});
`);
  await manager.query(`
    CREATE TABLE IF NOT EXISTS apartment_dispatch_claims (
      "scopeId" uuid PRIMARY KEY DEFAULT ${current} REFERENCES apartments(id),
      id uuid NOT NULL DEFAULT gen_random_uuid(), "claimedUntil" timestamptz NOT NULL
    );
    ALTER TABLE apartment_dispatch_claims ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS current_apartment ON apartment_dispatch_claims;
    CREATE POLICY current_apartment ON apartment_dispatch_claims USING ("scopeId"=${current}) WITH CHECK ("scopeId"=${current});
  `);
}
