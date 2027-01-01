import { cashRoomsSql } from '../../apartments';
import { cashLeasesSql, managedCashLeasesSql } from '../../leases';
import { flowTenantNamesSql } from '../../tenants';
import { LeaseCharge } from '../entities/lease-charge.entity';
import dayjs from 'dayjs';
import { Any, Between, EntityManager, In, IsNull, Not, Raw } from 'typeorm';
import { Bill, BillSource, BillStatus } from '../entities/bill.entity';
/** 先找当期整单的费用编号，避免为每张历史费用读取整单。日期参数仅由调用处绑定。 */
function issuedInPeriod(start: string, end: string) {
  return `SELECT i."billId" FROM bill_statements s JOIN bill_statement_items i ON i."statementId"=s.id WHERE s."dueDate">=${start} AND s."dueDate"<${end}`;
}

const issuedPeriodBillIds = issuedInPeriod('$4', '$5');
/** 预计应收按费用周期去重，收入按整单交租日归期。跨月时任一命中都必须保留。 */
export function monthlyBills(
  roomIds: string[],
  start: Date,
  end: Date,
  manager: Pick<EntityManager, 'getRepository'>,
) {
  const scope = {
    source: In([
      BillSource.INITIAL,
      BillSource.PERIODIC,
      BillSource.EXTRA,
      BillSource.SETTLEMENT,
      BillSource.HISTORY,
    ]),
    status: Not(In([BillStatus.VOID, BillStatus.UNVERIFIED])),
    lease: { roomId: Any(roomIds) },
  };
  const month = Between(start, dayjs.utc(end).subtract(1, 'day').toDate());
  return manager.getRepository(Bill).find({
    select: {
      id: true,
      leaseId: true,
      source: true,
      status: true,
      name: true,
      category: true,
      periodStart: true,
      billingCycleStart: true,
      dueDate: true,
      totalAmount: true,
      confirmedAmount: true,
      paidAmount: true,
      lease: { id: true, roomId: true },
      issuance: { billId: true, statement: { id: true, dueDate: true } },
    },
    where: [
      { ...scope, periodStart: month },
      // 单房已有租约索引缩小范围，直接匹配关联日期，避免枚举整栋当期账单。
      roomIds.length === 1
        ? { ...scope, issuance: { statement: { dueDate: month } } }
        : {
            ...scope,
            id: Raw(
              (alias) =>
                `${alias} IN (${issuedInPeriod(':periodStart', ':periodEnd')})`,
              {
                periodStart: start.toISOString().slice(0, 10),
                periodEnd: end.toISOString().slice(0, 10),
              },
            ),
          },
      { ...scope, dueDate: month },
      { ...scope, dueDate: IsNull(), billingCycleStart: month },
    ],
    relations: { lease: true, issuance: { statement: true } },
  });
}

export function billsForExport(manager: EntityManager, leaseIds: string[]) {
  return manager.find(Bill, {
    relations: { allocations: true },
    where: {
      leaseId: In(leaseIds),
      status: In([
        BillStatus.UNPAID,
        BillStatus.PARTIAL,
        BillStatus.PENDING,
        BillStatus.PAID,
      ]),
    },
    order: { id: 'ASC' },
  });
}

export function serviceChargesForExport(
  manager: EntityManager,
  leaseIds: string[],
) {
  return manager.findBy(LeaseCharge, {
    leaseId: In(leaseIds),
  });
}

export const receiptFlowsSql = `
 SELECT p.id,'payment' AS source,p."leaseId" AS reference,p."paidAt" AS at,p.amount,
 CASE WHEN p."reversalOfId" IS NOT NULL THEN '收款冲正' WHEN p.amount<0 THEN '退款' ELSE '收款' END AS kind,
 p.method::text,concat_ws(' · ',r."roomNo",t.name) AS title,p.note,p."reversalOfId" AS original
 FROM payments p JOIN (${cashLeasesSql}) l ON l.id=p."leaseId" JOIN (${cashRoomsSql}) r ON r.id=l."roomId" LEFT JOIN (${flowTenantNamesSql}) t ON t.id=l."tenantId"
 UNION ALL
 SELECT f.id,'refund',p."leaseId",f."refundedAt",-f.amount,'原款退款',f.method::text,concat_ws(' · ',r."roomNo",t.name),f.note,p.id
 FROM payment_refunds f JOIN payments p ON p.id=f."paymentId" JOIN (${cashLeasesSql}) l ON l.id=p."leaseId" JOIN (${cashRoomsSql}) r ON r.id=l."roomId" LEFT JOIN (${flowTenantNamesSql}) t ON t.id=l."tenantId"`;

// 月结与工作台共用到期日、抵扣及减免口径。
export const receivableProgressSql = `WITH tenant_leases AS (
        SELECT l.id,r."apartmentId",r."roomNo" FROM (${managedCashLeasesSql}) l JOIN (${cashRoomsSql}) r ON r.id=l."roomId" WHERE r."apartmentId"=ANY($1::uuid[])
      ), period_bills AS (
        SELECT l."apartmentId",l."roomNo",b.id, COALESCE(s."dueDate",b."dueDate",b."billingCycleStart") AS day, b.status, b."confirmedAmount", b."paidAmount", b."settlementOffsetAmount"
        FROM bills b JOIN tenant_leases l ON l.id=b."leaseId"
        LEFT JOIN bill_statement_items i ON i."billId"=b.id
        LEFT JOIN bill_statements s ON s.id=i."statementId"
        WHERE b.category <> 'DEPOSIT' AND b."deletedAt" IS NULL AND b.status NOT IN ('VOID','UNVERIFIED') AND b."confirmedAmount" > 0
          AND ((COALESCE(b."dueDate",b."billingCycleStart") >= $4 AND COALESCE(b."dueDate",b."billingCycleStart") < $5)
               OR b.id IN (${issuedPeriodBillIds}))
          AND COALESCE(s."dueDate",b."dueDate",b."billingCycleStart") >= $4
          AND COALESCE(s."dueDate",b."dueDate",b."billingCycleStart") < $5
      ), bill_amounts AS (
        SELECT b."apartmentId",b."roomNo",b.id,b.day,b.status, b."confirmedAmount"-b."paidAmount" AS balance,
          b."confirmedAmount" - b."settlementOffsetAmount" - COALESCE((
            SELECT SUM(a."discountAmount") FROM payment_allocations a WHERE a."billId"=b.id
          ),0) AS due
        FROM period_bills b
      )`;
