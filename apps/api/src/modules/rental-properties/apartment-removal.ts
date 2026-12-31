import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type {
  ApartmentImpactDto,
  ApartmentRemovalDto,
} from './dto/apartment-removal.dto';

/** 所有计数包含已归档记录，名称、编号和影响范围一并绑定本次确认。 */
export async function removalImpact(manager: EntityManager, id: string) {
  const [row] = await manager.query<Omit<ApartmentImpactDto, 'token'>[]>(
    `
 SELECT a.id,a.name,a.code,
 (SELECT count(*) FROM rooms)::int rooms,
 (SELECT count(*) FROM master_leases)::int contracts,
 (SELECT count(*) FROM leases WHERE "occupiesRoom" AND "deletedAt" IS NULL)::int occupied,
 (SELECT count(*) FROM leases)::int leases,
 (SELECT count(*) FROM bookings)::int bookings,
 ((SELECT count(*) FROM bills)+(SELECT count(*) FROM expenses))::int bills,
 ((SELECT count(*) FROM payments)+(SELECT count(*) FROM payment_refunds)+(SELECT count(*) FROM disbursements))::int payments,
 ((SELECT count(*) FROM deposits)+(SELECT count(*) FROM landlord_deposits))::int deposits,
 ((SELECT count(*) FROM checkouts)+(SELECT count(*) FROM master_leases WHERE "terminatedAt" IS NOT NULL))::int exits,
 (SELECT count(*) FROM maintenance_work_orders)::int orders,
 (SELECT count(*) FROM meter_readings)::int readings
 FROM apartments a WHERE a.id=$1 AND a."deletedAt" IS NULL AND a.id=current_setting('app.apartment_id')::uuid`,
    [id],
  );
  if (!row) throw new NotFoundException('公寓不存在');
  return {
    ...row,
    token: createHash('sha256').update(JSON.stringify(row)).digest('hex'),
  };
}

// 固定依赖顺序，不自动把新表或人员资料纳入删除范围。
const tables = [
  'apartment_dispatch_claims',
  'apartment_request_records',
  'outbox_events',
  'billing_attempts',
  'cash_request_statements',
  'cash_request_ids',
  'master_lease_termination_task_steps',
  'master_lease_termination_tasks',
  'lease_transfer_plans',
  'lease_checkout_plans',
  'bookings',
  'leasing_visits',
  'lease_import_handovers',
  'payment_allocations',
  'payment_refunds',
  'key_records',
  'deposit_transactions',
  'deposits',
  'payment_bills',
  'payments',
  'checkout_settlement_bills',
  'bill_refunds',
  'bill_audits',
  'bills',
  'bill_statements',
  'settlements',
  'checkout_extra_fees',
  'checkout_deposit_snapshots',
  'checkouts',
  'landlord_deposit_transactions',
  'landlord_deposits',
  'disbursements',
  'expense_audits',
  'utility_statements',
  'expense_items',
  'expenses',
  'work_order_rooms',
  'maintenance_work_orders',
  'meter_transitions',
  'meter_readings',
  'meters',
  'lease_amendments',
  'lease_charges',
  'lease_fees',
  'lease_contracts',
  'leases',
  'management_handovers',
  'apartment_management',
  'master_lease_escalations',
  'master_leases',
  'room_operating_history',
  'room_furnishings',
  'rooms',
  'lease_import_cutoffs',
  'import_batches',
  'import_plan_templates',
  'investment_scenarios',
  'fee_types',
];

/** 授权行排他锁阻止新增业务。保留人员与审计外键必需的匿名隔离标识，公寓资料和业务明细不可恢复。 */
export async function removeApartment(
  manager: EntityManager,
  id: string,
  input: ApartmentRemovalDto,
) {
  await manager.query(
    `SELECT 1 FROM apartment_access WHERE "apartmentId"=$1 AND "apartmentId"=current_setting('app.apartment_id')::uuid FOR UPDATE`,
    [id],
  );
  const impact = await removalImpact(manager, id);
  if (input.name !== impact.name || input.acknowledged !== true)
    throw new BadRequestException('请核对完整公寓名称和删除范围');
  if (input.token !== impact.token)
    throw new ConflictException('删除范围已变化，请重新核对');
  // 账单明细和入住记录由父表外键级联删除。已出具账单禁止直接移除明细。
  for (const table of tables)
    await manager.query(`DELETE FROM ${table} WHERE "scopeId"=$1`, [id]);
  await manager.query(
    'UPDATE apartment_invitations SET "closedAt"=now() WHERE "apartmentId"=$1 AND "closedAt" IS NULL',
    [id],
  );
  await manager.query(
    'UPDATE apartment_members SET "endedAt"=now(),"sessionVersion"="sessionVersion"+1 WHERE "apartmentId"=$1 AND "endedAt" IS NULL',
    [id],
  );
  await manager.query(
    'UPDATE apartment_access SET suspended=true,"suspendedAt"=now(),"accessVersion"="accessVersion"+1 WHERE "apartmentId"=$1',
    [id],
  );
  await manager.query(
    `UPDATE apartments SET name='已删除',address='已删除',"provinceCode"=NULL,"cityCode"=NULL,"countyCode"=NULL,"addressDetail"=NULL,code=NULL,floors=NULL,"defaultPowerUnitPrice"=NULL,"defaultWaterUnitPrice"=NULL,"deletedAt"=now(),"updatedAt"=now() WHERE id=$1`,
    [id],
  );
}
