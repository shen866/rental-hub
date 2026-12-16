import { HistogramOutline, RightOutline } from 'antd-mobile-icons';
import { BusinessLink } from '../../lib/businessRoutes';
import type { LedgerOverviewResponseDto } from '@rental-hub/api-client';
import MonthField from '../../components/MonthField';
import { currentMonth, formatMoney } from '../../lib/format';
import styles from './Dashboard.module.css';

/** 按月展示经营收入和成本，仅有账单查看权限时展示实收。 */
export default function DashboardStatistics({
  month,
  onMonthChange,
  data,
  monthCollected,
  canViewLedger,
}: {
  month: string;
  onMonthChange: (month: string) => void;
  data?: LedgerOverviewResponseDto;
  monthCollected?: number;
  canViewLedger: boolean;
}) {
  const monthLabel = month === currentMonth() ? '本月' : '所选月';
  const collected = formatMoney(monthCollected);
  const metrics = [
    {
      label: '经营收入',
      color: 'text-income-on-summary',
      amount: data?.receivable,
      estimate: data?.expectedReceivable,
    },
    {
      label: '经营成本',
      color: 'text-expense-on-summary',
      amount: data?.payable,
      estimate: data?.expectedPayable,
    },
  ];

  const scale = Math.max(data?.receivable ?? 0, data?.payable ?? 0);
  const showBars =
    scale > 0 && metrics.every(({ amount }) => amount != null && amount >= 0);
  return (
    <section aria-label="经营统计" className={styles.summary}>
      <div className={styles.heading}>
        <h2>
          {canViewLedger ? (
            <BusinessLink
              className="inline-flex items-center gap-1 min-h-11 text-inherit no-underline hover:underline"
              to={'/apartment-operations?period=' + month}
            >
              本公寓经营明细
              <RightOutline aria-hidden="true" />
            </BusinessLink>
          ) : (
            <>
              <HistogramOutline aria-hidden="true" />
              当月实收
            </>
          )}
        </h2>
        <MonthField
          appearance="borderless"
          value={month}
          onChange={onMonthChange}
        />
      </div>
      {!canViewLedger && (
        <strong
          className={styles.collected}
          data-long={collected.length > 12 || undefined}
        >
          {collected}
        </strong>
      )}
      {canViewLedger && (
        <dl className={styles.metrics}>
          {metrics.map(({ label, amount, estimate, color }) => (
            <div key={label}>
              <dt>
                {monthLabel}
                {label}
              </dt>
              <dd className={color}>
                <strong>{formatMoney(amount)}</strong>
                {showBars && (
                  <span aria-hidden="true" className={styles.track}>
                    <span
                      style={{ width: ((amount ?? 0) / scale) * 100 + '%' }}
                    />
                  </span>
                )}
                {estimate != null && estimate !== 0 && (
                  <small>含待出账预计额 {formatMoney(estimate)}</small>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
