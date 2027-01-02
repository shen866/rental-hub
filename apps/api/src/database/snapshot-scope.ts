import { randomUUID } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import { z } from 'zod';
import { businessTables, relations } from './business-scope';
import { prepareApartmentRuntime } from './apartment-runtime';
import { initializeApartmentAccess } from '../modules/identity/apartment-access';
import { employeePermissionCatalog } from '../modules/identity/permissions.constants';
import { monthlyBalances } from './reconcile';

const uuid = z.string().uuid();
const planSchema = z
  .object({
    database: z.string(),
    adminId: uuid,
    apartments: z.array(
      z
        .object({
          apartmentId: uuid,
          ownerId: uuid,
          members: z
            .array(
              z
                .object({
                  userId: uuid,
                  roles: z.array(z.string().min(1)).min(1),
                })
                .strict(),
            )
            .default([]),
        })
        .strict(),
    ),
    assignments: z
      .array(
        z
          .object({
            table: z.enum([
              'expenses',
              'import_batches',
              'investment_scenarios',
              'landlords',
              'tenants',
              'billing_attempts',
            ]),
            id: uuid,
            apartmentId: uuid,
          })
          .strict(),
      )
      .default([]),
  })
  .strict();
type Plan = z.infer<typeof planSchema>;

/** 仅允许在已恢复的快照中按显式名单处理，任一约束或对账失败回滚整次切换。 */
export async function convertSnapshot(
  manager: EntityManager,
  input: unknown,
  role: string,
) {
  const plan = planSchema.parse(input);
  if (!manager.queryRunner?.isTransactionActive)
    throw new Error('需要独立事务');
  const [state] = await manager.query<
    { db: string; initialized: boolean; scopeVersion: number }[]
  >(
    'SELECT current_database() db,initialized,"scopeVersion" FROM system_state FOR UPDATE',
  );
  if (
    !state?.initialized ||
    state.db !== plan.database ||
    (!/^rental_restore_\d+_\d+$/.test(state.db) &&
      !(process.env.NODE_ENV === 'test' && /_[a-f0-9]{32}$/.test(state.db)))
  )
    throw new Error('请指定已恢复的独立快照库');
  await manager.query("SET LOCAL TIME ZONE 'Asia/Shanghai'");
  if (state.scopeVersion === 1) {
    // 恢复备份时不带 ACL，重复准备必须重新验证并授权运行账号。
    await prepareApartmentRuntime(manager, role);
    return monthlyBalances(manager);
  }
  if (state.scopeVersion !== 0) throw new Error('快照数据版本不兼容');
  await manager.query(
    'LOCK TABLE ' +
      [
        ...businessTables,
        'users',
        'roles',
        'role_permissions',
        'operation_audits',
        'user_additional_roles',
      ].join(',') +
      ' IN ACCESS EXCLUSIVE MODE',
  );
  const apartments = await manager.query<{ id: string }[]>(
    'SELECT id FROM apartments',
  );
  if (
    apartmentListMismatch(
      plannedIds(plan),
      apartments.map((a) => a.id),
    )
  )
    throw new Error('须逐套确认全部公寓，包括停业和软删公寓');
  const original = await monthlyBalances(manager, false);
  await manager.query(
    'CREATE TABLE apartment_fee_defaults AS SELECT name FROM fee_types WHERE "deletedAt" IS NULL; UPDATE apartments SET "scopeId"=id',
  );
  for (const target of plan.assignments) {
    if (!plannedIds(plan).includes(target.apartmentId))
      throw new Error('未授权的归属');
    const assigned = await manager.query<{ id: string }[]>(
      `WITH changed AS (UPDATE ${target.table} SET "scopeId"=$1 WHERE id=$2 AND "scopeId" IS NULL RETURNING id) SELECT * FROM changed`,
      [target.apartmentId, target.id],
    );
    if (!assigned.length) throw new Error('指定记录缺失或重复 ' + target.id);
  }
  // 出具明细禁止任何 UPDATE，迁移事务独占表并对比除归属外的全部字段。
  await manager.query(`CREATE TEMP TABLE issued_before ON COMMIT DROP AS SELECT "billId",to_jsonb(i)-'scopeId' body FROM bill_statement_items i;
 ALTER TABLE bill_statement_items DISABLE TRIGGER protect_issued_item`);
  await propagate(manager);
  await manager.query(`ALTER TABLE bill_statement_items ENABLE TRIGGER protect_issued_item;
 DO $$ BEGIN IF EXISTS(SELECT FROM issued_before b FULL JOIN bill_statement_items i USING("billId") WHERE b.body IS DISTINCT FROM to_jsonb(i)-'scopeId') THEN RAISE EXCEPTION '账单明细发生变化'; END IF; END $$`);
  await splitSharedRecords(manager);
  await resolveHistory(manager);
  await assignHistoricalAudits(manager);
  await checkScope(manager);
  const expected = await monthlyBalances(manager);
  await manager.query(`SET CONSTRAINTS ALL IMMEDIATE;
 UPDATE system_state SET "apartmentMode"=true;`);
  await prepareApartmentRuntime(manager, role);
  await migrateMembers(manager, plan);
  if (
    JSON.stringify(original) !==
      JSON.stringify(await monthlyBalances(manager, false)) ||
    JSON.stringify(expected) !== JSON.stringify(await monthlyBalances(manager))
  )
    throw new Error('金额或单量核对失败');
  return expected;
}

function plannedIds(plan: Plan) {
  return plan.apartments.map((a) => a.apartmentId);
}
function apartmentListMismatch(planned: string[], existing: string[]) {
  return (
    planned.length !== existing.length ||
    existing.some((id) => !planned.includes(id))
  );
}

/** 只沿确定的业务引用推导。核销、换房等出现多个归属时由复合外键阻断。 */
async function propagate(manager: EntityManager) {
  const edges = relations.filter(
    ([, , parent]) => !['landlords', 'tenants', 'fee_types'].includes(parent),
  );
  const updates = edges.map(
    ([table, column, parent]) =>
      `UPDATE ${table} c SET "scopeId"=p."scopeId" FROM ${parent} p WHERE c."${column}"::text=p.id::text AND c."scopeId" IS NULL AND p."scopeId" IS NOT NULL;`,
  );
  updates.push(`UPDATE payments p SET "scopeId"=l."scopeId" FROM payment_bills l WHERE p.id=l."paymentId" AND p."scopeId" IS NULL AND l."scopeId" IS NOT NULL;
 UPDATE payments p SET "scopeId"=b."scopeId" FROM bookings b WHERE p.id=b."paymentId" AND p."scopeId" IS NULL AND b."scopeId" IS NOT NULL;
 UPDATE expenses p SET "scopeId"=b."scopeId" FROM expense_items b WHERE p.id=b."expenseId" AND p."scopeId" IS NULL AND b."scopeId" IS NOT NULL;`);
  await manager.query(`DO $$ DECLARE n integer; prior bigint; missing bigint; BEGIN FOR n IN 1..32 LOOP
 ${updates.join('\n')}
 SELECT ${businessTables.map((t) => '(SELECT count(*) FROM ' + t + ' WHERE "scopeId" IS NULL)').join('+')} INTO missing;
 EXIT WHEN prior=missing; prior:=missing; END LOOP; END $$;`);
}

/** 共用人员和费用类型只复制档案，交易保持原 ID 与原金额。 */
async function splitSharedRecords(manager: EntityManager) {
  await manager.query(
    'DROP INDEX "UQ_landlords_active_phone"; DROP INDEX uq_fee_types_name;',
  );
  for (const [table, source, column] of [
    ['tenants', 'leases', 'tenantId'],
    ['landlords', 'master_leases', 'landlordId'],
    ['fee_types', 'lease_fees', 'feeTypeId'],
  ]) {
    const targets =
      table === 'fee_types'
        ? 'SELECT id AS "scopeId" FROM apartments'
        : `SELECT DISTINCT "scopeId" FROM ${source} s WHERE s."${column}"=p.id`;
    await manager.query(`INSERT INTO apartment_mappings
 SELECT t."scopeId",'${table}',p.id,CASE WHEN row_number() OVER (PARTITION BY p.id ORDER BY t."scopeId")=1 THEN p.id ELSE gen_random_uuid() END
 FROM ${table} p CROSS JOIN LATERAL (${targets}) t WHERE t."scopeId" IS NOT NULL AND p."scopeId" IS NULL;
 UPDATE ${table} p SET "scopeId"=m."apartmentId" FROM apartment_mappings m WHERE m.kind='${table}' AND p.id=m."oldId" AND p.id=m."newId";
 INSERT INTO ${table} SELECT (jsonb_populate_record(NULL::${table},to_jsonb(p)||jsonb_build_object('id',m."newId",'scopeId',m."apartmentId"))).*
 FROM ${table} p JOIN apartment_mappings m ON m.kind='${table}' AND m."oldId"=p.id WHERE m."newId"<>p.id;
 UPDATE ${source} s SET "${column}"=m."newId" FROM apartment_mappings m WHERE m.kind='${table}' AND s."${column}"=m."oldId" AND s."scopeId"=m."apartmentId" AND m."newId"<>m."oldId";`);
  }
}

/** 不明文件和事件留在迁移角色独占的隔离表，禁止后台猜测执行。 */
async function resolveHistory(manager: EntityManager) {
  for (const [kind, table] of Object.entries({
    lease: 'leases',
    'master-lease': 'master_leases',
    apartment: 'apartments',
    bill: 'bills',
    payment: 'payments',
    disbursement: 'disbursements',
    checkout: 'checkouts',
    deposit: 'deposits',
  })) {
    await manager.query(
      `UPDATE outbox_events e SET "scopeId"=p."scopeId" FROM ${table} p WHERE e."aggregateType"=$1 AND e."aggregateId"::text=p.id::text`,
      [kind],
    );
  }
  for (const table of [
    'payments',
    'disbursements',
    'payment_refunds',
    'cash_request_statements',
  ]) {
    await manager.query(
      `UPDATE cash_request_ids r SET "scopeId"=s."scopeId" FROM ${table} s WHERE r."requestId"=s."requestId" AND r."scopeId" IS NULL;
       DO $$ BEGIN IF EXISTS (SELECT FROM cash_request_ids r JOIN ${table} s USING ("requestId") WHERE r."scopeId"<>s."scopeId") THEN RAISE EXCEPTION '同一资金请求存在跨寓交易'; END IF; END $$`,
    );
  }
  for (const table of [
    'rooms',
    'bills',
    'tenants',
    'lease_import_cutoffs',
    'lease_import_handovers',
  ]) {
    const column = table.startsWith('lease_import_')
      ? 'batchId'
      : 'importBatchId';
    await manager.query(
      `DO $$ BEGIN IF EXISTS (SELECT FROM import_batches b JOIN ${table} s ON s."${column}"::text=b.id::text WHERE b."scopeId" IS NOT NULL AND b."scopeId" IS DISTINCT FROM s."scopeId") THEN RAISE EXCEPTION '指定导入批次存在跨寓或未知归属记录'; END IF; END $$`,
    );
  }
  await isolateBatchSources(manager);
  for (const table of unassignedTables) {
    await manager.query(
      `CREATE TABLE quarantine_${table} AS SELECT * FROM ${table} WHERE "scopeId" IS NULL;DELETE FROM ${table} WHERE "scopeId" IS NULL`,
    );
  }
}

/** 原件留在隔离区。只为已有经营记录建立逐寓来源编号和交接日，避免复制原表内容或操作人。 */
async function isolateBatchSources(manager: EntityManager) {
  await manager.query(`INSERT INTO apartment_mappings
    SELECT x."scopeId",'import_batches',b.id,gen_random_uuid() FROM import_batches b JOIN (
      SELECT "scopeId","importBatchId" AS source FROM rooms
      UNION SELECT "scopeId","importBatchId" FROM bills
      UNION SELECT "scopeId","importBatchId" FROM tenants
      UNION SELECT "scopeId","batchId"::text FROM lease_import_handovers
    ) x ON x.source=b.id::text WHERE b."scopeId" IS NULL AND x."scopeId" IS NOT NULL;
    INSERT INTO import_batches (id,"scopeId",kind,status,"fileName","createdAt","updatedAt")
      SELECT m."newId",m."apartmentId",b.kind,'COMPLETED','历史原件隔离待核',b."createdAt",b."updatedAt"
      FROM apartment_mappings m JOIN import_batches b ON b.id=m."oldId" WHERE m.kind='import_batches';
    INSERT INTO lease_import_cutoffs ("batchId","scopeId","cutoffDate")
      SELECT m."newId",m."apartmentId",c."cutoffDate" FROM apartment_mappings m
      JOIN lease_import_cutoffs c ON c."batchId"=m."oldId" WHERE m.kind='import_batches';
    UPDATE lease_import_handovers h SET "batchId"=m."newId" FROM apartment_mappings m
      WHERE m.kind='import_batches' AND h."batchId"=m."oldId" AND h."scopeId"=m."apartmentId";
    CREATE TABLE quarantine_lease_import_cutoffs AS SELECT * FROM lease_import_cutoffs WHERE "scopeId" IS NULL;
    DELETE FROM lease_import_cutoffs WHERE "scopeId" IS NULL`);
  for (const table of ['rooms', 'bills', 'tenants']) {
    await manager.query(`UPDATE ${table} t SET "importBatchId"=m."newId"::text FROM apartment_mappings m
      WHERE m.kind='import_batches' AND t."importBatchId"=m."oldId"::text AND t."scopeId"=m."apartmentId"`);
  }
}

/** 旧操作没有成员身份。仅按仍可唯一定位的目标关联公寓，共用档案及未知操作留存待核。 */
async function assignHistoricalAudits(manager: EntityManager) {
  const targets = [
    ['apartments', 'apartment'],
    ['rooms', 'room'],
    ['leases', 'lease'],
    ['master_leases', 'masterlease'],
    ['bills', 'bill'],
    ['payment_refunds', 'paymentrefund'],
    ['payments', 'payment'],
    ['expenses', 'expense'],
    ['disbursements', 'disbursement'],
    ['checkouts', 'checkout'],
    ['bookings', 'booking'],
    ['maintenance_work_orders', 'workorder'],
    ['meters', 'meter'],
    ['lease_charges', 'leasecharge'],
    ['tenants', 'tenant'],
    ['landlords', 'landlord'],
    ['import_batches', 'importbatch'],
  ];
  for (const [table, kind] of targets) {
    await manager.query(
      `UPDATE operation_audits a SET "apartmentId"=t."scopeId",scope='historical'
      FROM ${table} t WHERE a.scope IS NULL AND a."targetId"=t.id::text
      AND lower(replace(a."targetType",'_',''))=ANY($1::text[])
      AND NOT EXISTS(SELECT FROM apartment_mappings m WHERE m.kind=$2 AND m."oldId"=t.id AND m."newId"<>m."oldId")`,
      [[kind, kind + 's'], table],
    );
  }
  await manager.query(`CREATE TABLE quarantine_operation_audits AS SELECT * FROM operation_audits WHERE scope IS NULL;
    DELETE FROM operation_audits WHERE scope IS NULL`);
}

/** 不接受未分配的交易，输出待核表和记录数，避免日志包含租客信息。 */
async function checkScope(manager: EntityManager) {
  const gaps = await manager.query<{ source: string; n: string }[]>(
    businessTables
      .map(
        (t) =>
          `SELECT '${t}' source,count(*) n FROM ${t} WHERE "scopeId" IS NULL HAVING count(*)>0`,
      )
      .join(' UNION ALL '),
  );
  if (gaps.length) throw new Error('待核对归属 ' + JSON.stringify(gaps));
}

/** 只导入明确列出的用户和主辅岗位，不根据旧所有者或手机号推定权限。 */
async function migrateMembers(manager: EntityManager, plan: Plan) {
  const admins = await manager.query<unknown[]>(
    'INSERT INTO system_admin ("userId") SELECT id FROM users WHERE id=$1 AND "disabledAt" IS NULL AND "activatedAt" IS NOT NULL RETURNING 1',
    [plan.adminId],
  );
  if (!admins.length) throw new Error('首位管理员无效');
  for (const item of plan.apartments) {
    const id = item.apartmentId;
    await initializeApartmentAccess(
      manager,
      id,
      item.ownerId,
      randomUUID(),
      'snapshot',
    );
    await manager.query(
      `UPDATE apartment_settings a SET "billingLeadDays"=s."billingLeadDays","meterReadingReminderDays"=s."meterReadingReminderDays","skipWorkOrderAcceptance"=coalesce(s."skipWorkOrderAcceptance",false) FROM system_state s WHERE a."apartmentId"=$1`,
      [id],
    );
    for (const member of item.members) {
      if (
        member.roles.some(
          (code) => code === 'partner' || code.startsWith('partner_'),
        ) &&
        member.roles.length !== 1
      )
        throw new Error('合伙人不能兼任');
      const [m] = await manager.query<{ id: string }[]>(
        'INSERT INTO apartment_members ("apartmentId","userId") SELECT $1,id FROM users WHERE id=$2 AND "disabledAt" IS NULL AND "activatedAt" IS NOT NULL RETURNING id',
        [id, member.userId],
      );
      if (!m) throw new Error('指定成员不可用');
      for (const [i, code] of member.roles.entries()) {
        await manager.query(
          `INSERT INTO apartment_roles("apartmentId",code,name,permissions,system)
 SELECT $1,r.code,r.name,ARRAY(SELECT permission FROM role_permissions WHERE "roleId"=r.id AND permission=ANY($3::text[])),false FROM roles r WHERE NOT system AND r.code=$2 ON CONFLICT DO NOTHING`,
          [id, code, employeePermissionCatalog],
        );
        const assigned = await manager.query<unknown[]>(
          'INSERT INTO apartment_member_roles SELECT $1,$2,id,$4 FROM apartment_roles WHERE "apartmentId"=$1 AND code=$3 RETURNING 1',
          [id, m.id, code, i === 0],
        );
        if (!assigned.length) throw new Error('未找到确认岗位 ' + code);
      }
    }
  }
  await manager.query(
    'UPDATE users SET "sessionVersion"="sessionVersion"+1,"roleId"=NULL;DELETE FROM user_additional_roles',
  );
}

const unassignedTables = [
  // 尚未建寓时有效名称已保留在默认费用中，旧档案连同停用项留待核对。
  'fee_types',
  'import_plan_templates',
  'import_batches',
  'outbox_events',
  'billing_attempts',
  'investment_scenarios',
  'tenants',
  'landlords',
  'lease_contracts',
];

/** 输出需人工复核的隔离表与行数。原件、个人信息和事件载荷仅留在迁移库中。 */
export async function quarantineInventory(manager: EntityManager) {
  const sources = [
    ...unassignedTables,
    'operation_audits',
    'lease_import_cutoffs',
  ];
  const existing = await manager.query<{ name: string }[]>(
    "SELECT relname AS name FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r' AND relname=ANY($1::text[])",
    [sources.map((source) => 'quarantine_' + source)],
  );
  const queries = existing.map(
    ({ name }) =>
      `SELECT '${name}' AS source,count(*)::text AS records FROM public.${name} HAVING count(*)>0`,
  );
  if (!queries.length) return [];
  return manager.query<{ source: string; records: string }[]>(
    queries.join(' UNION ALL ') + ' ORDER BY source',
  );
}
