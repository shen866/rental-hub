import type {
  Bill,
  BillCategory,
  BillingPeriodDto,
  Payment,
} from './generated/models';

export const billSourceLabels = {
  INITIAL: '首期账单',
  PERIODIC: '周期账单',
  DEPOSIT: '押金账单',
  EXTRA: '合同外账单',
  SETTLEMENT: '退租结算',
  WORK_ORDER: '工单账单',
  HISTORY: '外部导入',
} satisfies Record<Bill['source'], string>;

export const billCategoryLabels = {
  RENT: '租金',
  UTILITY: '水电费用',
  FEE: '固定费用',
  REPAIR: '维修维护',
  DEPOSIT: '押金',
  OTHER: '其他应收',
} satisfies Record<BillCategory, string>;

type BillIdentity = Pick<Bill, 'source' | 'name' | 'category'>;

/** 账单名称直接取费用名称。 */
export function billName(bill: BillIdentity): string {
  return bill.name?.trim() || billCategoryLabels[bill.category];
}

export function billClassification({ category, name, source }: BillIdentity) {
  if (source === 'WORK_ORDER' && category === 'REPAIR') {
    if (name === '保洁费') return '清洁保洁';
    if (name !== '维修费') return '工单服务';
  }
  return billCategoryLabels[category];
}

/** 按实际核销的账单展示收款信息，兼容单账单流水和租约预收。 */
export function receiptLabels(payment: Payment) {
  const allocatedBills = (payment.allocations ?? []).flatMap(({ bill }) =>
    bill ? [bill] : [],
  );
  const bills = allocatedBills.length
    ? allocatedBills
    : payment.bill
      ? [payment.bill]
      : [];
  if (!bills.length) {
    return payment.billId
      ? { name: '账单', classification: '—', source: '—' }
      : { name: '租约预收款', classification: '预收款', source: '租约预收' };
  }
  return {
    name: [...new Set(bills.map(billName))].join('、'),
    classification:
      [...new Set(bills.map(billClassification))].join('、') || '—',
    source: [
      ...new Set(bills.map(({ source }) => billSourceLabels[source])),
    ].join('、'),
  };
}

const BILLING_MONTH_NAMES = [
  '一月',
  '二月',
  '三月',
  '四月',
  '五月',
  '六月',
  '七月',
  '八月',
  '九月',
  '十月',
  '十一月',
  '十二月',
] as const;

/** 账期按交租日所属自然月命名，年份由页面单独展示。 */
export function billingPeriodName(billingMonth: string): string {
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.exec(billingMonth)?.[1];
  return month ? `${BILLING_MONTH_NAMES[Number(month) - 1]}账期` : '未知账期';
}

/** 按交租日期归属账期，不使用提前出账日或水电用量区间。 */
export function billBillingMonth(
  bill: Pick<Bill, 'dueDate' | 'billingCycleStart'>,
): string {
  return (bill.dueDate ?? bill.billingCycleStart).slice(0, 7);
}

/** 单张账单所属的月度账期名称。 */
export function billBillingPeriodName(
  bill: Pick<Bill, 'dueDate' | 'billingCycleStart'>,
): string {
  return billingPeriodName(billBillingMonth(bill));
}

/** 公寓和房号共同标识账单所属房间。 */
function billRoomLabel(lease?: Bill['lease'] | null): string {
  return [lease?.room?.apartment?.name, lease?.room?.roomNo]
    .filter(Boolean)
    .join(' ');
}

/** 列表与详情统一采用「账单类型 · 公寓房间 · 账期」标题。 */
export function billTitle(
  bill: BillIdentity &
    Pick<Bill, 'dueDate' | 'billingCycleStart'> & {
      lease?: Bill['lease'] | null;
    },
): string {
  return [
    billName(bill),
    billRoomLabel(bill.lease),
    billBillingPeriodName(bill),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** 账期标题采用「公寓房间 · 月份」，年份作为辅助信息展示。 */
export function billingPeriodTitle(
  billingPeriod: Pick<BillingPeriodDto, 'billingMonth' | 'bills'>,
): string {
  return [
    billRoomLabel(billingPeriod.bills[0]?.lease),
    billingPeriodName(billingPeriod.billingMonth).replace(/账期$/, ''),
  ]
    .filter(Boolean)
    .join(' · ');
}
