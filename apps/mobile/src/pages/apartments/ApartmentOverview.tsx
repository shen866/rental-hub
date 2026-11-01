import { useLedgerControllerApartmentPeriod } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import MonthField from '../../components/MonthField';
import Section from '../../components/Section';
import { formatMoney } from '../../lib/format';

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
        <div className="entity-metrics">
          <div className="metric">
            <span className="metric-label">应收</span>
            <strong className="metric-value income">
              {formatMoney(data?.receivable)}
            </strong>
          </div>
          <div className="metric">
            <span className="metric-label">应付</span>
            <strong className="metric-value">
              {formatMoney(data?.payable)}
            </strong>
          </div>
          <div className="metric">
            <span className="metric-label">经营毛利</span>
            <strong className="metric-value">
              {formatMoney(data?.grossProfit)}
            </strong>
          </div>
          <div className="metric">
            <span className="metric-label">出租率</span>
            <strong className="metric-value">
              {data?.occupancy == null
                ? '—'
                : `${Math.round(data.occupancy * 100)}%`}
            </strong>
          </div>
          <div className="metric">
            <span className="metric-label">有效租约</span>
            <strong className="metric-value">
              {data?.effectiveLeaseCount ?? 0} 份
            </strong>
          </div>
          <div className="metric">
            <span className="metric-label">空置天数</span>
            <strong className="metric-value">
              {data?.vacancyDays ?? 0} 天
            </strong>
          </div>
        </div>
      </AsyncContent>
    </Section>
  );
}
