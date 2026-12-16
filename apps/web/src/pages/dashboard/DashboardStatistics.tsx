import { HistogramOutline, RightOutline } from 'antd-mobile-icons';
import { BusinessLink } from '../../lib/businessRoutes';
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
  const monthLabel = month === currentMonth() ? '本月' : '所选月';
  const total = formatMoney(canViewLedger ? data?.grossProfit : monthCollected);
  const metrics = [
    {
      label: '经营收入',
      color: 'text-income',
      amount: data?.receivable,
      estimate: data?.expectedReceivable,
    },
    {
      label: '经营成本',
      color: 'text-expense',
      amount: data?.payable,
      estimate: data?.expectedPayable,
    },
  ];

  const scale = Math.max(data?.receivable ?? 0, data?.payable ?? 0);
  const showBars =
    scale > 0 && metrics.every(({ amount }) => amount != null && amount >= 0);
  return (
    <section aria-label="经营统计" className={'card-frame ' + styles.summary}>
      <div className={styles.profit}>
        <div className={styles.heading}>
          <h2>
            <HistogramOutline aria-hidden="true" />
            {canViewLedger ? `${monthLabel}经营毛利` : '当月实收'}
          </h2>
          <MonthField
            appearance="borderless"
            value={month}
            onChange={onMonthChange}
          />
        </div>
        <div className={styles.balance}>
          <strong data-long={total.length > 12 || undefined}>{total}</strong>
          {canViewLedger && (
            <BusinessLink to={'/apartment-operations?period=' + month}>
              {apartment ? '本公寓经营明细' : '各公寓经营明细'}
              <RightOutline aria-hidden="true" />
            </BusinessLink>
          )}
        </div>
        {canViewLedger && data && data.writeOffLoss > 0 && (
          <small>已扣核销损失 {formatMoney(data.writeOffLoss)}</small>
        )}
      </div>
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
                  <small className="text-muted">
                    含待出账预计额 {formatMoney(estimate)}
                  </small>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
