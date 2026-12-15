import { Button } from 'antd-mobile';
import { HistogramOutline, RightOutline } from 'antd-mobile-icons';
import { useBusinessNavigate } from '../../lib/businessRoutes';
import type { LedgerOverviewResponseDto } from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import MonthField from '../../components/MonthField';
import { currentMonth, formatMoney } from '../../lib/format';
import styles from './Dashboard.module.css';

/** 展示所选月份的经营统计，仅有账单查看权限时展示月已收。 */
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
  const { apartment } = useAuth();
  const navigate = useBusinessNavigate();
  const monthLabel = month === currentMonth() ? '本月' : '所选月';
  const total = formatMoney(canViewLedger ? data?.grossProfit : monthCollected);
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

  return (
    <section aria-label="经营统计" className={styles.summary}>
      <div className="flex items-start flex-wrap gap-3">
        <div className={styles.total}>
          <span className="metric-label">
            {canViewLedger ? `${monthLabel}经营毛利` : '当月实收'}
          </span>
          <strong
            data-long={total.length > 12 || undefined}
            className={canViewLedger ? undefined : 'text-income-on-summary'}
          >
            {total}
          </strong>
          {canViewLedger && data && data.writeOffLoss > 0 && (
            <small className={styles.note}>
              已扣核销损失 {formatMoney(data.writeOffLoss)}
            </small>
          )}
        </div>
        <div className="ms-auto [--adm-button-text-color:var(--summary-ink)]">
          <MonthField
            appearance="borderless"
            value={month}
            onChange={onMonthChange}
          />
        </div>
      </div>
      {canViewLedger && (
        <dl className={styles.metrics}>
          {metrics.map(({ label, amount, estimate, color }) => (
            <div key={label}>
              <dt className="metric-label">
                {monthLabel}
                {label}
              </dt>
              <dd className="m-0">
                <span className={`metric-value ${color}`}>
                  {formatMoney(amount)}
                </span>
                {estimate != null && estimate !== 0 && (
                  <small className={styles.note}>
                    含待出账预计额 {formatMoney(estimate)}
                  </small>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {canViewLedger && (
        <Button
          size="small"
          block
          className={styles.detailsLink}
          onClick={() => void navigate(`/apartment-operations?period=${month}`)}
        >
          <span className="grid grid-cols-[auto_1fr_auto] items-center gap-2 [&_svg:first-child]:text-[20px] [&_svg:first-child]:text-inherit">
            <HistogramOutline aria-hidden="true" />
            <span>{apartment ? '本公寓经营明细' : '各公寓经营明细'}</span>
            <RightOutline aria-hidden="true" />
          </span>
        </Button>
      )}
    </section>
  );
}
