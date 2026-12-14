import { ConflictException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { OperatingRecord } from './operating-record-deletion.service';

const empty = 'SELECT NULL::uuid AS id WHERE false';

/** 固定 SQL 只使用绑定的根记录 ID，关联范围在清理前锁定。 */
export async function deleteOperatingRecords(
  manager: EntityManager,
  target: OperatingRecord,
  id: string,
) {
  const rooms =
    target === 'apartment'
      ? 'SELECT id FROM rooms WHERE "apartmentId"=$1'
      : target === 'room'
        ? 'SELECT $1::uuid AS id'
        : empty;
  const masterLeases =
    target === 'apartment'
      ? 'SELECT id FROM master_leases WHERE "apartmentId"=$1'
      : target === 'masterLease'
        ? 'SELECT $1::uuid AS id'
        : empty;
  const affectedManagement = await manager.query<{ apartmentId: string }[]>(
    `WITH deletion_args AS (SELECT $1::uuid)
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
  const leases = await manager.query<
    { id: string; roomId: string; apartmentId: string }[]
  >(
    `WITH RECURSIVE affected(id) AS (
       SELECT id FROM leases WHERE ${leaseSelector}
       UNION SELECT l.id FROM leases l JOIN affected a
         ON a.id=l."renewedFromLeaseId" OR a.id=l."transferFromLeaseId"
     )
     SELECT l.id,l."roomId",r."apartmentId" FROM leases l JOIN affected a ON a.id=l.id
     JOIN rooms r ON r.id=l."roomId" ORDER BY l.id FOR UPDATE OF l`,
    target === 'booking' || target === 'workOrder' ? [] : [id],
  );
  // 租客删除本身覆盖其所有公寓，其余入口不能沿换房链越过公寓边界。
  const apartmentId = target === 'apartment' ? id : leases[0]?.apartmentId;
  if (
    target !== 'tenant' &&
    leases.some((lease) => lease.apartmentId !== apartmentId)
  )
    throw new ConflictException(
      '存在跨公寓的后续租约，无法删除，请先核对换房记录',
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
    `WITH deletion_args AS (SELECT $1::uuid)
     SELECT id FROM rooms WHERE id IN (${rooms}) OR id=ANY($2::uuid[]) OR "apartmentId"=ANY($3::uuid[]) ORDER BY id FOR UPDATE`,
    [id, roomIds, managementApartments],
  );
  const workOrders =
    target === 'workOrder'
      ? 'SELECT $1::uuid AS id'
      : target === 'apartment'
        ? 'SELECT id FROM maintenance_work_orders WHERE "apartmentId"=$1'
        : target === 'room'
          ? `SELECT "workOrderId" FROM work_order_rooms
       GROUP BY "workOrderId" HAVING bool_and("roomId"=$1)`
          : empty;
  const expenses = `SELECT id FROM expenses WHERE "masterLeaseId" IN (${masterLeases})
    OR "sourceWorkOrderId" IN (${workOrders})${target === 'apartment' ? ' OR "apartmentId"=$1' : ''}`;
  const bookings =
    target === 'booking'
      ? 'SELECT $1::uuid AS id'
      : `SELECT id FROM bookings WHERE "roomId" IN (${rooms})`;
  await deleteDependents(manager, {
    id,
    target,
    rooms,
    masterLeases,
    leaseIds,
    workOrders,
    expenses,
    bookings,
  });
  await restoreRoomStates(manager, roomIds, managementApartments);
}

type DeletionScope = {
  id: string;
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
  const meters = `SELECT id FROM meters WHERE "roomId" IN (${rooms})${target === 'apartment' ? ' OR "apartmentId"=$1' : ''}`;
  const readings = `SELECT id FROM meter_readings WHERE "meterId" IN (${meters}) OR "leaseId" IN (${leases})
    OR "masterLeaseId" IN (SELECT id::text FROM (${masterLeases}) AS contracts)`;
  const targets = [
    'SELECT $1::uuid AS id',
    rooms,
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
  const queries = [
    `DELETE FROM outbox_events WHERE "aggregateId" IN (SELECT id::text FROM (${targets}) scoped)`,
    `DELETE FROM cash_request_ids WHERE "targetId" IN (SELECT id::text FROM (${targets}) scoped)
       OR "requestId" IN (SELECT "requestId" FROM cash_request_statements WHERE "statementId" IN (${statements}))`,
    `DELETE FROM billing_attempts WHERE "targetId" IN (${masterLeases} UNION ALL ${leases})`,
    `DELETE FROM lease_transfer_plans WHERE "targetRoomId" IN (${rooms})`,
    `DELETE FROM bookings WHERE id IN (${bookings}) OR "paymentId" IN (${payments})`,
    `DELETE FROM lease_import_handovers WHERE "leaseId" IN (${leases})`,
    `UPDATE lease_import_handovers SET "waterReadingId"=NULL WHERE "waterReadingId" IN (${readings})`,
    `UPDATE lease_import_handovers SET "powerReadingId"=NULL WHERE "powerReadingId" IN (${readings})`,
    `DELETE FROM payment_allocations WHERE "paymentId" IN (${payments})`,
    `DELETE FROM payment_refunds WHERE "paymentId" IN (${payments})`,
    `DELETE FROM key_records WHERE "leaseId" IN (${leases})`,
    `DELETE FROM deposit_transactions WHERE "depositId" IN (${deposits})`,
    `DELETE FROM deposits WHERE id IN (${deposits})`,
    `DELETE FROM payments WHERE id IN (${payments})`,
    `DELETE FROM checkout_settlement_bills WHERE "billId" IN (${bills})`,
    `DELETE FROM bill_refunds WHERE "billId" IN (${bills})`,
    `DELETE FROM bill_audits WHERE "billId" IN (${bills})`,
    `DELETE FROM bills WHERE id IN (${bills})`,
    `DELETE FROM bill_statements WHERE id IN (${statements})`,
    `DELETE FROM settlements WHERE "checkoutId" IN (${checkouts})`,
    `DELETE FROM checkouts WHERE id IN (${checkouts})`,
    `DELETE FROM landlord_deposit_transactions WHERE "landlordDepositId" IN (${landlordDeposits})`,
    `DELETE FROM landlord_deposits WHERE id IN (${landlordDeposits})`,
    `DELETE FROM disbursements WHERE "expenseId" IN (${expenses})`,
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
    `DELETE FROM master_leases WHERE id IN (${masterLeases})`,
    `DELETE FROM room_operating_history WHERE "roomId" IN (${rooms})`,
    `DELETE FROM rooms WHERE id IN (${rooms})`,
  ];
  if (target === 'apartment')
    queries.push(
      'DELETE FROM apartment_management WHERE "apartmentId"=$1',
      'DELETE FROM apartments WHERE id=$1',
    );
  if (target === 'tenant') queries.push('DELETE FROM tenants WHERE id=$1');
  for (const query of queries) {
    // 始终绑定两个参数，避免作用域切换时出现无类型或缺失的参数。
    await manager.query(
      `WITH deletion_args AS (SELECT $1::uuid, $2::uuid[]) ${query}`,
      [id, leaseIds],
    );
  }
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
