import { LeaseCharge } from '../entities/lease-charge.entity';
import dayjs from 'dayjs';
import { Any, Between, EntityManager, In, IsNull, Not, Raw } from 'typeorm';
import { Bill, BillSource, BillStatus } from '../entities/bill.entity';
/** 先找当期整单的费用编号，避免为每张历史费用读取整单。日期参数仅由调用处绑定。 */
function issuedInPeriod(start: string, end: string) {
  return `SELECT i."billId" FROM bill_statements s JOIN bill_statement_items i ON i."statementId"=s.id WHERE s."dueDate">=${start} AND s."dueDate"<${end}`;
}

export const issuedPeriodBillIds = issuedInPeriod('$4', '$5');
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
