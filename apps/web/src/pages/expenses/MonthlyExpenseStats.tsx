import { useExpensesControllerSummary } from '@rental-hub/api-client';
import { currentMonth, formatMoney } from '../../lib/format';
import styles from './MonthlyExpenseStats.module.css';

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
    <section className={styles.summary} aria-label="本月应付概览">
      <time className={styles.period} dateTime={period}>
        {period.replace('-', ' 年 ')} 月
      </time>
      <dl className={styles.stats}>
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
