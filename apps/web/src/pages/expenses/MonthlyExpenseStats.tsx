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
    <section
      className="min-w-0 p-4 rounded-ui-card bg-surface border border-solid border-line tabular-nums"
      aria-label="本月应付概览"
    >
      <time
        className="block mb-2 text-brand-ink font-semibold text-ui-secondary"
        dateTime={period}
      >
        {period.replace('-', ' 年 ')} 月
      </time>
      <dl
        className="flex flex-wrap [&>div]:flex-[1_0_auto] gap-3 m-0 [&>div:last-child_dd]:text-expense
        [&_dt]:text-muted [&_dt]:text-ui-meta [&_dd]:[margin:var(--space-4)_0_0] [&_dd]:text-ui-metric
        [&_dd]:font-semibold [&_dd]:whitespace-nowrap [&_dd]:leading-ui-display"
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
