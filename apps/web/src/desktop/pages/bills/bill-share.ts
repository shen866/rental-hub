import { billBillingMonth } from '@rental-hub/api-client';
import { BillStatus, type LeaseBillGroupDto } from '@rental-hub/api-client';
import { billName, billBillingPeriodName, billRemaining } from './bill';
import { formatAmount, formatDate } from '../../lib/format';

/** Build a WeChat-ready summary of collectible bills for one room. */
export function buildBillShareText(group: LeaseBillGroupDto): string {
  const bills = group.unsettled.filter(
    (bill) => bill.status !== BillStatus.PENDING && billRemaining(bill) > 0,
  );
  const billLines = bills.flatMap((bill) => {
    const title = [
      billName(bill),
      `${billBillingMonth(bill).slice(0, 4)}年${billBillingPeriodName(bill)}`,
    ]
      .filter(Boolean)
      .join(' · ');
    const paidLine =
      bill.paidAmount > 0 ? `  已收：¥${formatAmount(bill.paidAmount)}` : null;
    const dueLine = bill.dueDate
      ? `  截止日期：${formatDate(bill.dueDate)}`
      : null;
    return [
      `【${title}】`,
      `  应收：¥${formatAmount(bill.totalAmount)}`,
      ...(paidLine ? [paidLine] : []),
      `  待付：¥${formatAmount(billRemaining(bill))}`,
      ...(dueLine ? [dueLine] : []),
    ];
  });

  return [
    `【${group.apartmentName} ${group.roomNo} 账单】`,
    `租客：${group.tenantName}`,
    '',
    ...billLines,
    '',
    `待付合计：¥${formatAmount(group.collectibleRemaining)}`,
    '如已付款，请忽略此消息。',
  ].join('\n');
}
