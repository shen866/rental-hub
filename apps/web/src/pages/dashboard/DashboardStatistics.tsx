import { HistogramOutline, RightOutline } from 'antd-mobile-icons';
import { Link } from 'react-router-dom';
import type { LedgerOverviewResponseDto } from '@rental-hub/api-client';
import MonthField from '../../components/MonthField';
import { formatMoney } from '../../lib/format';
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
  const metricPairs = [
    {
      label: '已收/应收',
      actual: data?.billProgress.received,
      due: data?.billProgress.receivable,
    },
    {
      label: '已付/应付',
      actual: data?.billProgress.paid,
      due: data?.billProgress.payable,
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
            {canViewLedger ? '经营毛利' : '当月实收'}
          </span>
          <strong>
            {formatMoney(canViewLedger ? data?.grossProfit : monthCollected)}
          </strong>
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
          {metricPairs.map(({ label, actual, due }) => (
            <div key={label}>
              <dt className={metricStyles.metricLabel}>{label}</dt>
              <dd className={dashboardStatsStyles.amountPair}>
                {formatMoney(actual)}/{formatMoney(due)}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {canViewLedger && (
        <Link
          className={dashboardStatsStyles.detailLink}
          to={`/apartment-operations?period=${month}`}
        >
          <HistogramOutline aria-hidden="true" />
          <span>各公寓经营明细</span>
          <RightOutline aria-hidden="true" />
        </Link>
      )}
    </section>
  );
}
