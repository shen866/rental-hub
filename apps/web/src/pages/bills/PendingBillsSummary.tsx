import type { BillStatementDto } from '@rental-hub/api-client';
import { formatMoney } from '../../lib/format';

/** 汇总选定月份的全部账单，搜索和状态筛选只改变下方列表。 */
export default function PendingBillsSummary({
  month,
  bills,
}: {
  month: string;
  bills: BillStatementDto[];
}) {
  const pendingCount = bills.filter(
    (bill) => bill.collectibleAmount > 0,
  ).length;

  function sum(field: 'totalAmount' | 'collectibleAmount' | 'refundAmount') {
    return formatMoney(
      bills.reduce((cents, bill) => cents + Math.round(bill[field] * 100), 0) /
        100,
    );
  }
  return (
    <section
      className="px-4 py-3 rounded-ui-summary [color:var(--adm-color-white)]
        [background:var(--summary-gradient)]
        shadow-ui-card tabular-nums"
      aria-label="月度应收概览"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-ui-secondary">
        <span>{month.replace('-', ' 年 ')} 月应收</span>
        <span className="text-ui-meta">{pendingCount} 张待收账单</span>
      </div>
      <dl className="summary-amounts">
        <div>
          <dt>本月待收</dt>
          <dd className="text-ui-metric leading-ui-display">
            {sum('collectibleAmount')}
          </dd>
        </div>
        <div>
          <dt>账单票面</dt>
          <dd>{sum('totalAmount')}</dd>
        </div>
        <div>
          <dt>待退款</dt>
          <dd className="text-expense-on-summary">{sum('refundAmount')}</dd>
        </div>
      </dl>
    </section>
  );
}
