import { Button } from 'antd-mobile';
import { HistogramOutline, RightOutline } from 'antd-mobile-icons';
import { useNavigate } from 'react-router-dom';
import type { LedgerOverviewResponseDto } from '@rental-hub/api-client';
import MonthField from '../../components/MonthField/MonthField';
import { currentMonth, formatMoney } from '../../lib/format';
import dashboardStatsStyles from './DashboardStatistics.module.css';
import metricStyles from '../../styles/metric.module.css';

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
  const navigate = useNavigate();
  const monthLabel = month === currentMonth() ? '本月' : '所选月';
  const metrics = [
    {
      label: '经营收入',
      amount: data?.receivable,
      estimate: data?.expectedReceivable,
    },
    {
      label: '经营成本',
      amount: data?.payable,
      estimate: data?.expectedPayable,
    },
  ];

  return (
    <section
      aria-label="经营统计"
      className={dashboardStatsStyles.dashboardFinance}
    >
      <div className={dashboardStatsStyles.heading}>
        <div className={dashboardStatsStyles.profit}>
          <span className={metricStyles.metricLabel}>
            {canViewLedger ? `${monthLabel}经营毛利` : '当月实收'}
          </span>
          <strong>
            {formatMoney(canViewLedger ? data?.grossProfit : monthCollected)}
          </strong>
          {canViewLedger && data && data.writeOffLoss > 0 && (
            <small className={dashboardStatsStyles.note}>
              已扣核销损失 {formatMoney(data.writeOffLoss)}
            </small>
          )}
        </div>
        <div className={dashboardStatsStyles.month}>
          <MonthField
            appearance="borderless"
            value={month}
            onChange={onMonthChange}
          />
        </div>
      </div>
      {canViewLedger && (
        <dl className={dashboardStatsStyles.metrics}>
          {metrics.map(({ label, amount, estimate }) => (
            <div key={label}>
              <dt className={metricStyles.metricLabel}>
                {monthLabel}
                {label}
              </dt>
              <dd className={dashboardStatsStyles.amount}>
                <span className={metricStyles.metricValue}>
                  {formatMoney(amount)}
                </span>
                {estimate != null && estimate !== 0 && (
                  <small className={dashboardStatsStyles.note}>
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
          className={dashboardStatsStyles.detailButton}
          onClick={() => void navigate(`/apartment-operations?period=${month}`)}
        >
          <span className={dashboardStatsStyles.detailContent}>
            <HistogramOutline aria-hidden="true" />
            <span>各公寓经营明细</span>
            <RightOutline aria-hidden="true" />
          </span>
        </Button>
      )}
    </section>
  );
}
