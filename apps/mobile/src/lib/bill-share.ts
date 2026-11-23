import {
  billName,
  billBillingPeriodName,
  billBillingMonth,
} from '@rental-hub/api-client';
import { BillStatus, type LeaseBillGroupDto } from '@rental-hub/api-client';
import { formatDate, formatMoney } from './format';

/** Create a shareable payment summary for one room. */
export function buildBillShareText(group: LeaseBillGroupDto): string {
  const bills = group.unsettled.filter(
    (bill) =>
      bill.status !== BillStatus.PENDING &&
      bill.confirmedAmount - bill.paidAmount > 0,
  );
  const details = bills.flatMap((bill) => [
    `【${billName(bill)} · ${billBillingMonth(bill).slice(0, 4)}年${billBillingPeriodName(bill)}】`,
    `  应收：${formatMoney(bill.totalAmount)}`,
    ...(bill.paidAmount > 0 ? [`  已收：${formatMoney(bill.paidAmount)}`] : []),
    `  待付：${formatMoney(bill.confirmedAmount - bill.paidAmount)}`,
    ...(bill.dueDate ? [`  截止日期：${formatDate(bill.dueDate)}`] : []),
  ]);

  return [
    `【${group.apartmentName} ${group.roomNo} 账单】`,
    `租客：${group.tenantName}`,
    '',
    ...details,
    '',
    `待付合计：${formatMoney(group.collectibleRemaining)}`,
    '如已付款，请忽略此消息。',
  ].join('\n');
}
