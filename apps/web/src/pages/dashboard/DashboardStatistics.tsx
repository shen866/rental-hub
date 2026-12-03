import { HistogramOutline, RightOutline } from 'antd-mobile-icons';
import { Link } from 'react-router-dom';
import type { LedgerOverviewResponseDto } from '@rental-hub/api-client';
import MonthField from '../../components/MonthField';
import { formatMoney } from '../../lib/format';
import dashboardStatsStyles from './DashboardStatistics.module.css';
import cardStyles from '../../styles/card.module.css';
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
  const metrics = [
    { label: '应收', value: data?.receivable },
    { label: '已收', value: data?.received },
    { label: '应付', value: data?.payable },
    { label: '已付', value: data?.paid },
  ];

  return (
    <section aria-labelledby="finance-heading">
      <h2 id="finance-heading" className={cardStyles.sectionHeading}>
        经营统计
      </h2>
      <div className={dashboardStatsStyles.dashboardFinance}>
        <div className={dashboardStatsStyles.heading}>
          <div className={dashboardStatsStyles.profit}>
            <span className={metricStyles.metricLabel}>
              {canViewLedger ? '经营毛利' : '已收'}
            </span>
            <strong>
              {formatMoney(canViewLedger ? data?.grossProfit : monthCollected)}
            </strong>
          </div>
          <div className={dashboardStatsStyles.month}>
            <MonthField
              appearance="pill"
              value={month}
              onChange={onMonthChange}
            />
          </div>
        </div>
        {canViewLedger && (
          <div className={dashboardStatsStyles.metrics}>
            {metrics.map(({ label, value }) => (
              <div key={label} className={metricStyles.metric}>
                <span className={metricStyles.metricLabel}>{label}</span>
                <strong className={metricStyles.metricValue}>
                  {formatMoney(value)}
                </strong>
              </div>
            ))}
          </div>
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
      </div>
    </section>
  );
}
