import { useLedgerControllerApartmentPeriod } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import MonthField from '../../components/MonthField';
import Section from '../../components/Section';
import { formatMoney } from '../../lib/format';
import metricStyles from '../../styles/metric.module.css';

/** 经营中公寓的月度台账摘要。 */
export default function ApartmentOverview({
  apartmentId,
  period,
  onPeriodChange,
}: {
  apartmentId: string;
  period: string;
  onPeriodChange: (value: string) => void;
}) {
  const query = useLedgerControllerApartmentPeriod(apartmentId, { period });
  const data = query.data?.data;
  return (
    <Section
      title="经营概况"
      extra={<MonthField value={period} onChange={onPeriodChange} />}
    >
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
      >
        <div className={metricStyles.entityMetrics}>
          <div className={metricStyles.metric}>
            <span className={metricStyles.metricLabel}>应收</span>
            <strong
              className={`${metricStyles.metricValue} ${metricStyles.income}`}
            >
              {formatMoney(data?.receivable)}
            </strong>
          </div>
          <div className={metricStyles.metric}>
            <span className={metricStyles.metricLabel}>应付</span>
            <strong className={metricStyles.metricValue}>
              {formatMoney(data?.payable)}
            </strong>
          </div>
          <div className={metricStyles.metric}>
            <span className={metricStyles.metricLabel}>经营毛利</span>
            <strong className={metricStyles.metricValue}>
              {formatMoney(data?.grossProfit)}
            </strong>
          </div>
          <div className={metricStyles.metric}>
            <span className={metricStyles.metricLabel}>出租率</span>
            <strong className={metricStyles.metricValue}>
              {data?.occupancy == null
                ? '—'
                : `${Math.round(data.occupancy * 100)}%`}
            </strong>
          </div>
          <div className={metricStyles.metric}>
            <span className={metricStyles.metricLabel}>有效租约</span>
            <strong className={metricStyles.metricValue}>
              {data?.effectiveLeaseCount ?? 0} 份
            </strong>
          </div>
          <div className={metricStyles.metric}>
            <span className={metricStyles.metricLabel}>空置天数</span>
            <strong className={metricStyles.metricValue}>
              {data?.vacancyDays ?? 0} 天
            </strong>
          </div>
        </div>
      </AsyncContent>
    </Section>
  );
}
