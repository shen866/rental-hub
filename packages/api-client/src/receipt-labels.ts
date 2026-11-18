import type { Bill, BillItemCategory, Payment } from './generated/models';

export const receivableSourceLabels = {
  INITIAL: '首期账单',
  PERIODIC: '周期账单',
  DEPOSIT: '押金账单',
  EXTRA: '合同外账单',
  SETTLEMENT: '退租结算',
  WORK_ORDER: '工单账单',
  HISTORY: '外部导入',
} satisfies Record<Bill['source'], string>;

export const receivableCategoryLabels = {
  RENT: '租金',
  UTILITY: '水电费用',
  FEE: '固定费用',
  REPAIR: '维修维护',
  DEPOSIT: '押金',
  OTHER: '其他应收',
} satisfies Record<BillItemCategory, string>;

type ReceivableBill = Pick<Bill, 'source' | 'billingDate'> & {
  name?: string | null;
  items?: Bill['items'] | null;
};

/** 优先使用账单名称快照，兼容缺少名称的历史记录。 */
export function receivableName(bill: ReceivableBill): string {
  if (bill.name?.trim()) return bill.name;
  if (bill.source === 'DEPOSIT') {
    return (
      bill.items?.find(({ category }) => category === 'DEPOSIT')?.name ??
      receivableSourceLabels.DEPOSIT
    );
  }
  if (bill.source === 'PERIODIC' && bill.billingDate) {
    return `${bill.billingDate.slice(0, 7)} 账期`;
  }
  return receivableSourceLabels[bill.source];
}

export function receivableItemClassification(
  { category, name }: Bill['items'][number],
  source: Bill['source'],
) {
  if (source === 'WORK_ORDER' && category === 'REPAIR') {
    if (name === '保洁费') return '清洁保洁';
    if (name !== '维修费') return '工单服务';
  }
  return receivableCategoryLabels[category];
}

function receivableCategories(bill: ReceivableBill) {
  if (bill.items?.length) {
    return bill.items.map((item) =>
      receivableItemClassification(item, bill.source),
    );
  }
  return bill.source === 'DEPOSIT' ? [receivableCategoryLabels.DEPOSIT] : [];
}

export function receivableClassification(bill: ReceivableBill) {
  return [...new Set(receivableCategories(bill))].join('、') || '—';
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
      ? { name: '应收账单', classification: '—', source: '—' }
      : { name: '租约预收款', classification: '预收款', source: '租约预收' };
  }
  return {
    name: [...new Set(bills.map(receivableName))].join('、'),
    classification:
      [...new Set(bills.flatMap(receivableCategories))].join('、') || '—',
    source: [
      ...new Set(bills.map(({ source }) => receivableSourceLabels[source])),
    ].join('、'),
  };
}
