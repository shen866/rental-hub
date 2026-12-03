import {
  billBillingMonth,
  billBillingPeriodName,
  type Bill,
} from '@rental-hub/api-client';

type BillPeriod = Pick<
  Bill,
  'source' | 'category' | 'dueDate' | 'billingCycleStart'
> & { billingMonth?: string };

/** 月度账期只适用于按期计费或导入的租金、水电及固定费用。 */
export function hasBillBillingPeriod(bill: BillPeriod) {
  return (
    ['RENT', 'UTILITY', 'FEE'].includes(bill.category) &&
    ['INITIAL', 'PERIODIC', 'HISTORY'].includes(bill.source)
  );
}

/** 非周期费用不展示由底层日期推导出的月度账期。 */
export function billPeriodLabel(bill: BillPeriod) {
  if (!hasBillBillingPeriod(bill)) return '';
  return `${billBillingMonth(bill).slice(0, 4)}年${billBillingPeriodName(bill)}`;
}
