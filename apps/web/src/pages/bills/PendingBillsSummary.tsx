import type { BillStatementDto } from '@rental-hub/api-client';
import MonthField from '../../components/MonthField';
import { formatMoney } from '../../lib/format';

/** 汇总选定月份的全部账单，搜索和状态筛选只改变下方列表。 */
export default function PendingBillsSummary({
  month,
  bills,
  onSelect,
  onMonthChange,
}: {
  month: string;
  onSelect: (value: string) => void;
  bills?: BillStatementDto[];
  onMonthChange: (value: string) => void;
}) {
  const pendingCount = bills?.filter(
    (bill) => bill.collectibleAmount > 0,
  ).length;

  function sum(field: 'totalAmount' | 'collectibleAmount' | 'refundAmount') {
    if (!bills) return '—';
    return formatMoney(
      bills.reduce((cents, bill) => cents + Math.round(bill[field] * 100), 0) /
        100,
    );
  }
  return (
    <section
      className="px-4 pt-1 pb-4 rounded-ui-summary [color:var(--adm-color-white)]
        [background:var(--summary-gradient)]
        shadow-ui-card tabular-nums"
      aria-label="月度应收概览"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-1 text-ui-secondary [--adm-button-text-color:var(--summary-ink)]">
        <div className="-ms-3">
          <MonthField
            appearance="borderless"
            label="选择账单月份"
            value={month}
            onChange={onMonthChange}
          />
        </div>
        <span className="text-ui-meta">{pendingCount ?? '—'} 张待收账单</span>
      </div>
      <dl className="summary-amounts mt-0">
        <div className="relative min-h-11 content-center">
          <dt>
            <button
              type="button"
              onClick={() => onSelect('未收齐')}
              className="min-h-0 text-inherit bg-transparent border-0 p-0 after:absolute after:inset-0"
            >
              账期待收 ›
            </button>
          </dt>
          <dd className="text-ui-metric leading-ui-display">
            {sum('collectibleAmount')}
          </dd>
        </div>
        <div className="relative min-h-11 content-center">
          <dt>
            <button
              type="button"
              onClick={() => onSelect('全部')}
              className="min-h-0 text-inherit bg-transparent border-0 p-0 after:absolute after:inset-0"
            >
              账单总额 ›
            </button>
          </dt>
          <dd>{sum('totalAmount')}</dd>
        </div>
        <div className="relative min-h-11 content-center">
          <dt>
            <button
              type="button"
              onClick={() => onSelect('待退款')}
              className="min-h-0 text-inherit bg-transparent border-0 p-0 after:absolute after:inset-0"
            >
              待退款 ›
            </button>
          </dt>
          <dd className="text-expense-on-summary">{sum('refundAmount')}</dd>
        </div>
      </dl>
    </section>
  );
}
