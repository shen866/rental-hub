import { useExpensesControllerSummary } from '@rental-hub/api-client';
import { currentMonth, formatMoney } from '../../lib/format';

/** 展示当前公寓筛选范围内的本月应付及已付金额。 */
export default function MonthlyExpenseStats({
  apartmentId,
}: {
  apartmentId?: string;
}) {
  const period = currentMonth();
  const expenses = useExpensesControllerSummary({ period, apartmentId });
  const metrics = [
    ['本月应付', expenses.data?.data.totalPayable],
    ['本月已付', expenses.data?.data.totalPaid],
  ] as const;
  return (
    <section className="min-w-0" aria-label="本月应付概览">
      <time className="block mb-2 text-muted text-ui-meta" dateTime={period}>
        {period.replace('-', ' 年 ')} 月
      </time>
      <dl
        className="grid auto-cols-fr grid-flow-col gap-2 m-0 [&>div]:p-4 [&>div]:border [&>div]:border-solid
        [&>div]:border-line [&>div]:rounded-ui-card [&>div]:bg-surface [&>div:first-child_dd]:text-brand-ink
        [&_dt]:text-muted [&_dt]:text-ui-meta [&_dd]:[margin:var(--space-4)_0_0] [&_dd]:text-ui-metric
        [&_dd]:font-semibold [&_dd]:[overflow-wrap:anywhere] [&_dd]:leading-ui-display"
      >
        {metrics.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value == null ? '—' : formatMoney(value)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
