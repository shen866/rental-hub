import { NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

/** 锁定误录公寓，按外键顺序删除业务记录；保留共用人员和导入批次。 */
export async function deleteApartment(manager: EntityManager, id: string) {
  const apartment = await manager.query<{ id: string }[]>(
    'SELECT id FROM apartments WHERE id=$1 FOR UPDATE',
    [id],
  );
  if (!apartment.length) throw new NotFoundException('公寓不存在');
  const rooms = 'SELECT id FROM rooms WHERE "apartmentId"=$1';
  const contracts = 'SELECT id FROM master_leases WHERE "apartmentId"=$1';
  const leases = `SELECT id FROM leases WHERE "roomId" IN (${rooms})`;
  const expenses = `SELECT id FROM expenses WHERE "apartmentId"=$1 OR "masterLeaseId" IN (${contracts})`;
  const payments = `SELECT id FROM payments WHERE "leaseId" IN (${leases})`;
  const bills = `SELECT id FROM bills WHERE "leaseId" IN (${leases})`;
  const meters = `SELECT id FROM meters WHERE "apartmentId"=$1 OR "roomId" IN (${rooms})`;
  const checkout = `"masterLeaseId" IN (${contracts}) OR "leaseId" IN (${leases})`;
  const statements = `SELECT id FROM bill_statements WHERE "leaseId" IN (${leases})`;
  const targets = [
    rooms,
    contracts,
    leases,
    expenses,
    payments,
    bills,
    statements,
    `SELECT id FROM deposits WHERE "leaseId" IN (${leases})`,
    `SELECT id FROM landlord_deposits WHERE "masterLeaseId" IN (${contracts})`,
    'SELECT $1::uuid AS id',
    `SELECT id FROM checkouts WHERE ${checkout}`,
    `SELECT id FROM settlements WHERE "checkoutId" IN (SELECT id FROM checkouts WHERE ${checkout})`,
    `SELECT id FROM disbursements WHERE "expenseId" IN (${expenses})`,
  ].join(' UNION ALL ');
  const queries = [
    `DELETE FROM outbox_events WHERE "aggregateId" IN (SELECT id::text FROM (${targets}) scoped)`,
    `DELETE FROM billing_attempts WHERE "targetId" IN (${contracts} UNION ALL ${leases})`,
    `DELETE FROM cash_request_ids WHERE "targetId" IN (SELECT id::text FROM (${targets}) scoped)
       OR "requestId" IN (SELECT "requestId" FROM cash_request_statements WHERE "statementId" IN (${statements}))`,
    `DELETE FROM lease_transfer_plans WHERE "targetRoomId" IN (${rooms})`,
    `UPDATE leases SET "transferFromLeaseId"=NULL WHERE "transferFromLeaseId" IN (${leases}) AND "roomId" NOT IN (${rooms})`,
    `DELETE FROM bookings WHERE "roomId" IN (${rooms})`,
    `DELETE FROM lease_import_handovers WHERE "leaseId" IN (${leases})`,
    `DELETE FROM payment_allocations WHERE "paymentId" IN (${payments})`,
    `DELETE FROM payment_refunds WHERE "paymentId" IN (${payments})`,
    `DELETE FROM key_records WHERE "leaseId" IN (${leases})`,
    `DELETE FROM deposit_transactions WHERE "depositId" IN (SELECT id FROM deposits WHERE "leaseId" IN (${leases}))`,
    `DELETE FROM deposits WHERE "leaseId" IN (${leases})`,
    `DELETE FROM payments WHERE "leaseId" IN (${leases})`,
    `DELETE FROM checkout_settlement_bills WHERE "billId" IN (${bills})`,
    `DELETE FROM bill_refunds WHERE "billId" IN (${bills})`,
    `DELETE FROM bill_audits WHERE "billId" IN (${bills})`,
    `DELETE FROM bills WHERE "leaseId" IN (${leases})`,
    `DELETE FROM bill_statements WHERE "leaseId" IN (${leases})`,
    `DELETE FROM settlements WHERE "checkoutId" IN (SELECT id FROM checkouts WHERE ${checkout})`,
    `DELETE FROM checkouts WHERE ${checkout}`,
    `DELETE FROM landlord_deposit_transactions WHERE "landlordDepositId" IN (SELECT id FROM landlord_deposits WHERE "masterLeaseId" IN (${contracts}))`,
    `DELETE FROM landlord_deposits WHERE "masterLeaseId" IN (${contracts})`,
    `DELETE FROM disbursements WHERE "expenseId" IN (${expenses})`,
    `DELETE FROM expense_audits WHERE "expenseId" IN (${expenses})`,
    `DELETE FROM utility_statements WHERE "expenseId" IN (${expenses})`,
    `DELETE FROM expenses WHERE id IN (${expenses})`,
    'DELETE FROM maintenance_work_orders WHERE "apartmentId"=$1',
    `DELETE FROM master_lease_termination_tasks WHERE "masterLeaseId" IN (${contracts})`,
    `DELETE FROM meter_readings WHERE "meterId" IN (${meters})`,
    `DELETE FROM meters WHERE id IN (${meters})`,
    ...['lease_amendments', 'lease_charges', 'lease_fees'].map(
      (table) => `DELETE FROM ${table} WHERE "leaseId" IN (${leases})`,
    ),
    `DELETE FROM leases WHERE id IN (${leases})`,
    `DELETE FROM management_handovers WHERE "masterLeaseId" IN (${contracts})`,
    'DELETE FROM apartment_management WHERE "apartmentId"=$1',
    'DELETE FROM master_leases WHERE "apartmentId"=$1',
    `DELETE FROM room_operating_history WHERE "roomId" IN (${rooms})`,
    'DELETE FROM rooms WHERE "apartmentId"=$1',
    'DELETE FROM apartments WHERE id=$1',
  ];
  for (const sql of queries) await manager.query(sql, [id]);
}
