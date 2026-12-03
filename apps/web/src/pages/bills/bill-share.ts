import {
  billBillingMonth,
  billName,
  BillStatus,
  type LeaseBillGroupDto,
  type BillingPeriodDto,
} from '@rental-hub/api-client';
import { formatDate, formatMoney } from '../../lib/format';

/** 按账期从早到晚列出可收项目，末尾汇总当前分享范围的待付金额和最早截止日。 */
export function buildBillShareText(
  statement: LeaseBillGroupDto | BillingPeriodDto,
): string {
  const isPeriod = 'billingMonth' in statement;
  const bills = isPeriod ? statement.bills : statement.unsettled;
  const room = bills[0]?.lease?.room;
  const roomLabel = isPeriod
    ? [room?.apartment?.name, room?.roomNo].filter(Boolean).join(' ')
    : `${statement.apartmentName} ${statement.roomNo}`;
  const total = isPeriod
    ? statement.collectibleAmount
    : statement.collectibleRemaining;
  let earliestDueDate = isPeriod ? null : statement.earliestDueDate;
  const itemsByMonth = new Map<string, string[]>();
  for (const bill of bills) {
    if (
      isPeriod &&
      (!bill.totalAmount ||
        bill.totalAmount < 0 ||
        !['UNPAID', 'PARTIAL', 'WRITTEN_OFF'].includes(bill.status))
    )
      continue;
    const remaining =
      (bill.confirmedAmount ?? bill.totalAmount ?? 0) - bill.paidAmount;
    if (bill.status === BillStatus.PENDING || remaining <= 0) continue;

    if (
      isPeriod &&
      bill.dueDate &&
      (!earliestDueDate || bill.dueDate < earliestDueDate)
    )
      earliestDueDate = bill.dueDate;
    const month = billBillingMonth(bill);
    const item = `${billName(bill)}：${formatMoney(remaining)}`;
    const items = itemsByMonth.get(month);
    if (items) items.push(item);
    else itemsByMonth.set(month, [item]);
  }

  const months = [...itemsByMonth].sort(([a], [b]) => a.localeCompare(b));
  const includeYear =
    new Set(months.map(([month]) => month.slice(0, 4))).size > 1;
  const sections = months.map(([month, items]) => {
    const [year, monthNumber] = month.split('-');
    const label = `${includeYear ? `${year}年` : ''}${Number(monthNumber)}月账单`;
    return [
      `【${[roomLabel, label].filter(Boolean).join(' ')}】`,
      ...items,
    ].join('\n');
  });

  return [
    sections.join('\n\n'),
    `待付合计：${formatMoney(total)}`,
    ...(earliestDueDate ? [`截止日期：${formatDate(earliestDueDate)}`] : []),
  ].join('\n');
}
