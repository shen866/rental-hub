import type {
  BillsControllerStatementsView,
  BillStatementDto,
} from '@rental-hub/api-client';

export const statementViewLabels: Record<
  BillsControllerStatementsView,
  string
> = {
  COLLECTIBLE: '未收齐',
  UNPAID: '待收款',
  PARTIAL: '部分收款',
  PAID: '已结清',
  REFUND: '待退款',
  PENDING: '待确认',
  VOID: '已作废',
  WRITTEN_OFF: '已核销',
};

/** 根据明细核销情况计算整单的展示状态。 */
export function statementStatus(bill: BillStatementDto) {
  if (bill.refundAmount > 0) return '待退款';
  if (bill.collectibleAmount > 0)
    return bill.fees.some((fee) => fee.paidAmount > 0) ? '部分收款' : '待收款';
  if (bill.fees.every((fee) => fee.status === 'VOID')) return '已作废';
  if (bill.fees.some((fee) => fee.status === 'WRITTEN_OFF')) return '已核销';
  if (bill.fees.some((fee) => ['PENDING', 'UNVERIFIED'].includes(fee.status)))
    return '待确认';
  return '已结清';
}

export function statementStatusColor(
  status: ReturnType<typeof statementStatus>,
) {
  const colors = {
    待退款: 'error',
    部分收款: 'processing',
    待收款: 'warning',
    已作废: 'default',
    已核销: 'default',
    待确认: 'warning',
    已结清: 'success',
  };
  return `var(--status-${colors[status]})`;
}
