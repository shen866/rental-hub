import { ConflictException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { OperatingRecord } from './operating-record-deletion.service';

const empty = 'SELECT NULL::uuid AS id WHERE false';

/** 固定 SQL 只使用绑定的根记录 ID，关联范围在清理前锁定。 */
export async function deleteOperatingRecords(
  manager: EntityManager,
  ...[target, id]:
    ['room', string[]] | [Exclude<OperatingRecord, 'room'>, string]
) {
  const rooms = target === 'room' ? 'SELECT unnest($1::uuid[]) AS id' : empty;
  const rootType = target === 'room' ? 'uuid[]' : 'uuid';
  const masterLeases =
    target === 'masterLease' ? 'SELECT $1::uuid AS id' : empty;
  const affectedManagement = await manager.query<{ apartmentId: string }[]>(
    `WITH deletion_args AS (SELECT $1::${rootType})
     SELECT "apartmentId" FROM apartment_management
     WHERE "currentMasterLeaseId" IN (${masterLeases})
       OR ("currentMasterLeaseId" IS NULL AND "lastEndedMasterLeaseId" IN (${masterLeases}))`,
    [id],
  );
  const leaseSelector =
    target === 'lease'
      ? 'id=$1'
      : target === 'tenant'
        ? '"tenantId"=$1'
        : `"roomId" IN (${rooms}) OR "masterLeaseId" IN (${masterLeases})`;
  const leases = await manager.query<{ id: string; roomId: string }[]>(
    `WITH RECURSIVE affected(id) AS (
       SELECT id FROM leases WHERE ${leaseSelector}
       UNION SELECT l.id FROM leases l JOIN affected a
         ON a.id=l."renewedFromLeaseId" OR a.id=l."transferFromLeaseId"
     )
     SELECT l.id,l."roomId" FROM leases l JOIN affected a ON a.id=l.id
     ORDER BY l.id FOR UPDATE OF l`,
    target === 'booking' || target === 'workOrder' ? [] : [id],
  );
  if (
    target === 'lease' &&
    (
      await manager.query<unknown[]>(
        'SELECT 1 FROM leases WHERE ("transferFromLeaseId"=$1 OR (id=$1 AND "transferFromLeaseId" IS NOT NULL)) AND "deletedAt" IS NULL',
        [id],
      )
    ).length
  )
    throw new ConflictException('换房前后合同关联，不能单独删除');
  const leaseIds = leases.map((lease) => lease.id);
  const roomIds = [...new Set(leases.map((lease) => lease.roomId))];
  const managementApartments = affectedManagement.map((row) => row.apartmentId);
  await manager.query(
    `WITH deletion_args AS (SELECT $1::${rootType})
     SELECT id FROM rooms WHERE id IN (${rooms}) OR id=ANY($2::uuid[]) OR "apartmentId"=ANY($3::uuid[]) ORDER BY id FOR UPDATE`,
    [id, roomIds, managementApartments],
  );
  const workOrders =
    target === 'workOrder'
      ? 'SELECT $1::uuid AS id'
      : target === 'room'
        ? `SELECT "workOrderId" FROM work_order_rooms
       GROUP BY "workOrderId" HAVING bool_and("roomId"=ANY($1::uuid[]))`
        : empty;
  const expenses = `SELECT id FROM expenses WHERE "masterLeaseId" IN (${masterLeases})
    OR "utilityContractId" IN (${masterLeases}) OR "sourceWorkOrderId" IN (${workOrders})`;
  const bookings =
    target === 'booking'
      ? 'SELECT $1::uuid AS id'
      : `SELECT id FROM bookings WHERE "roomId" IN (${rooms})`;
  const cashImpact = await deleteDependents(manager, {
    id,
    rootType,
    target,
    rooms,
    masterLeases,
    leaseIds,
    workOrders,
    expenses,
    bookings,
  });
  await restoreRoomStates(manager, roomIds, managementApartments);
  return cashImpact;
}

type DeletionScope = {
  id: string | string[];
  rootType: 'uuid' | 'uuid[]';
  target: OperatingRecord;
  rooms: string;
  masterLeases: string;
  leaseIds: string[];
  workOrders: string;
  expenses: string;
  bookings: string;
};

/** 按引用顺序删除账务与经营记录。共用工单仅移除被删除的房间关联。 */
async function deleteDependents(manager: EntityManager, scope: DeletionScope) {
  const {
    id,
    rootType,
    target,
    rooms,
    masterLeases,
    leaseIds,
    workOrders,
    expenses,
    bookings,
  } = scope;
  const leases = 'SELECT unnest($2::uuid[]) AS id';
  const payments = `SELECT id FROM payments WHERE "leaseId" IN (${leases})`;
  const bills = `SELECT id FROM bills WHERE "leaseId" IN (${leases})`;
  const statements = `SELECT id FROM bill_statements WHERE "leaseId" IN (${leases})`;
  const deposits = `SELECT id FROM deposits WHERE "leaseId" IN (${leases})`;
  const landlordDeposits = `SELECT id FROM landlord_deposits WHERE "masterLeaseId" IN (${masterLeases})`;
  const checkouts = `SELECT id FROM checkouts WHERE "leaseId" IN (${leases}) OR "masterLeaseId" IN (${masterLeases})`;
  const meters = `SELECT id FROM meters WHERE "roomId" IN (${rooms})`;
  const readings = `SELECT id FROM meter_readings WHERE "meterId" IN (${meters}) OR "leaseId" IN (${leases})
    OR "masterLeaseId" IN (SELECT id::text FROM (${masterLeases}) AS contracts)`;
  const targets = [
    target === 'room' ? rooms : 'SELECT $1::uuid AS id',
    masterLeases,
    leases,
    bills,
    payments,
    statements,
    deposits,
    landlordDeposits,
    checkouts,
    workOrders,
    expenses,
    bookings,
    meters,
    readings,
    `SELECT id FROM settlements WHERE "checkoutId" IN (${checkouts})`,
    `SELECT id FROM disbursements WHERE "expenseId" IN (${expenses})`,
  ].join(' UNION ALL ');
  // 仅汇总实际删除的现金流水，不再叠加核销、押金台账或已转入租约收款的预订。
  const queries = [
    `DELETE FROM outbox_events WHERE "aggregateId" IN (SELECT id::text FROM (${targets}) scoped)`,
    `DELETE FROM cash_request_ids WHERE "targetId" IN (SELECT id::text FROM (${targets}) scoped)
       OR "requestId" IN (SELECT "requestId" FROM cash_request_statements WHERE "statementId" IN (${statements}))`,
    `DELETE FROM billing_attempts WHERE "targetId" IN (${masterLeases} UNION ALL ${leases})`,
    `DELETE FROM lease_transfer_plans WHERE "targetRoomId" IN (${rooms})`,
    {
      remove: `DELETE FROM bookings WHERE id IN (${bookings}) OR "paymentId" IN (${payments}) RETURNING "depositAmount","paymentId","refundedAt"`,
      summary: `sum("depositAmount") FILTER (WHERE "paymentId" IS NULL) AS "bookingReceipts",
      sum("depositAmount") FILTER (WHERE "refundedAt" IS NOT NULL) AS "bookingRefunds"`,
    },
    `DELETE FROM lease_import_handovers WHERE "leaseId" IN (${leases})`,
    `UPDATE lease_import_handovers SET "waterReadingId"=NULL WHERE "waterReadingId" IN (${readings})`,
    `UPDATE lease_import_handovers SET "powerReadingId"=NULL WHERE "powerReadingId" IN (${readings})`,
    `DELETE FROM payment_allocations WHERE "paymentId" IN (${payments})`,
    {
      remove: `DELETE FROM payment_refunds WHERE "paymentId" IN (${payments}) RETURNING amount`,
      summary: `sum(amount) AS refunds`,
    },
    `DELETE FROM key_records WHERE "leaseId" IN (${leases})`,
    `DELETE FROM deposit_transactions WHERE "depositId" IN (${deposits})`,
    `DELETE FROM deposits WHERE id IN (${deposits})`,
    {
      remove: `DELETE FROM payments WHERE id IN (${payments}) RETURNING amount,"reversalOfId"`,
      summary: `sum(amount) FILTER (WHERE "reversalOfId" IS NULL) AS receipts,
      sum(-amount) FILTER (WHERE "reversalOfId" IS NOT NULL) AS "receiptReversals"`,
    },
    `DELETE FROM checkout_settlement_bills WHERE "billId" IN (${bills})`,
    `DELETE FROM bill_refunds WHERE "billId" IN (${bills})`,
    `DELETE FROM bill_audits WHERE "billId" IN (${bills})`,
    `DELETE FROM bills WHERE id IN (${bills})`,
    `DELETE FROM bill_statements WHERE id IN (${statements})`,
    `DELETE FROM settlements WHERE "checkoutId" IN (${checkouts})`,
    `DELETE FROM checkouts WHERE id IN (${checkouts})`,
    `DELETE FROM landlord_deposit_transactions WHERE "landlordDepositId" IN (${landlordDeposits})`,
    `DELETE FROM landlord_deposits WHERE id IN (${landlordDeposits})`,
    {
      remove: `DELETE FROM disbursements WHERE "expenseId" IN (${expenses}) RETURNING amount,"reversalOfId"`,
      summary: `sum(amount) FILTER (WHERE amount>0) AS disbursements,
      sum(-amount) FILTER (WHERE "reversalOfId" IS NOT NULL) AS "disbursementReversals",
      sum(-amount) FILTER (WHERE amount<0 AND "reversalOfId" IS NULL) AS recoveries`,
    },
    `DELETE FROM expense_audits WHERE "expenseId" IN (${expenses})`,
    `DELETE FROM utility_statements WHERE "expenseId" IN (${expenses})`,
    `DELETE FROM expenses WHERE id IN (${expenses})`,
    `DELETE FROM maintenance_work_orders WHERE id IN (${workOrders})`,
    `DELETE FROM work_order_rooms WHERE "roomId" IN (${rooms})`,
    `DELETE FROM master_lease_termination_task_steps WHERE "leaseId" IN (${leases})`,
    `DELETE FROM master_lease_termination_tasks WHERE "masterLeaseId" IN (${masterLeases})`,
    `DELETE FROM meter_readings WHERE id IN (${readings})`,
    `DELETE FROM meters WHERE id IN (${meters})`,
    `DELETE FROM lease_amendments WHERE "leaseId" IN (${leases})`,
    `DELETE FROM lease_charges WHERE "leaseId" IN (${leases})`,
    `DELETE FROM leases WHERE id IN (${leases})`,
    `DELETE FROM management_handovers WHERE "masterLeaseId" IN (${masterLeases})`,
    `UPDATE apartment_management SET "currentMasterLeaseId"=NULL WHERE "currentMasterLeaseId" IN (${masterLeases})`,
    `UPDATE apartment_management SET "lastEndedMasterLeaseId"=NULL WHERE "lastEndedMasterLeaseId" IN (${masterLeases})`,
    `DELETE FROM apartment_management WHERE "currentMasterLeaseId" IS NULL AND "lastEndedMasterLeaseId" IS NULL
       AND "apartmentId" IN (SELECT "apartmentId" FROM master_leases WHERE id IN (${masterLeases}))`,
    {
      remove: `DELETE FROM master_leases WHERE id IN (${masterLeases}) RETURNING "exitIncome","exitExpense"`,
      summary: `sum("exitIncome") AS "exitIncome",sum("exitExpense") AS "exitExpense"`,
    },
    `DELETE FROM room_operating_history WHERE "roomId" IN (${rooms})`,
    `DELETE FROM rooms WHERE id IN (${rooms})`,
  ];
  if (target === 'tenant') queries.push('DELETE FROM tenants WHERE id=$1');
  // PostgreSQL numeric 保持十进制文本，以元为单位，未发生的分类不进入审计。
  const cashImpact: Record<string, string> = {};
  const args = `WITH deletion_args AS (SELECT $1::${rootType}, $2::uuid[])`;
  for (const query of queries) {
    // 始终绑定两个参数，避免作用域切换时出现无类型或缺失的参数。
    if (typeof query === 'string') {
      await manager.query(`${args} ${query}`, [id, leaseIds]);
      continue;
    }
    const [totals] = await manager.query<Record<string, string | null>[]>(
      `${args}, removed AS (${query.remove}) SELECT ${query.summary} FROM removed`,
      [id, leaseIds],
    );
    for (const [key, value] of Object.entries(totals))
      if (value !== null) cashImpact[key] = value;
  }
  return cashImpact;
}

/** 剩余租约仍占用的房间保留房态，其余按公寓当前经营阶段释放。 */
async function restoreRoomStates(
  manager: EntityManager,
  roomIds: string[],
  managementApartments: string[],
) {
  if (!roomIds.length && !managementApartments.length) return;
  await manager.query(
    `UPDATE rooms r SET status=CASE a.status
         WHEN 'OPERATING' THEN 'VACANT'::rooms_status_enum
         WHEN 'CLOSED' THEN 'EXITED'::rooms_status_enum
         ELSE 'PENDING_START'::rooms_status_enum END,
       "handoverOn"=NULL, "vacantSince"=CASE WHEN a.status='OPERATING' THEN now() END
     FROM apartment_overview a
     WHERE a.id=r."apartmentId" AND r."deletedAt" IS NULL
       AND ((r.id=ANY($1::uuid[]) AND r.status IN ('OCCUPIED','PENDING_MOVE_IN','PENDING_MOVE_OUT'))
         OR (r."apartmentId"=ANY($2::uuid[]) AND a.status <> 'OPERATING'))
       AND NOT EXISTS (SELECT FROM leases l WHERE l."roomId"=r.id AND l."occupiesRoom" AND l."deletedAt" IS NULL)`,
    [roomIds, managementApartments],
  );
}
