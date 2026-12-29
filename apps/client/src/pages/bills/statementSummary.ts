import type { StatementRowDto } from '@rental-hub/api-client';

/** 待收与待退可能并存，不能相减，也不能用原应收替代实收。 */
export function statementSummary(
  row: Pick<
    StatementRowDto,
    | 'status'
    | 'collectibleAmount'
    | 'refundAmount'
    | 'paidAmount'
    | 'totalAmount'
  >,
) {
  if (row.collectibleAmount > 0)
    return {
      status:
        row.paidAmount > 0
          ? '部分收款'
          : row.status === 'PARTIAL'
            ? '部分抵扣或减免'
            : '未收',
      label: '待收',
      amount: row.collectibleAmount,
    };
  if (row.refundAmount > 0)
    return { status: '待退', label: '应退', amount: row.refundAmount };
  if (row.status === 'VOID')
    return { status: '已作废', label: '原应收', amount: row.totalAmount };
  if (row.status === 'PENDING')
    return { status: '待确认', label: '已收', amount: row.paidAmount };
  return {
    status: row.status === 'WRITTEN_OFF' ? '已核销' : '已结清',
    label: '已收',
    amount: row.paidAmount,
  };
}
