import { useLedgerControllerApartmentPeriod } from '@rental-hub/api-client';
import AsyncContent from '../../../../components/AsyncContent/AsyncContent';
import MonthField from '../../../../components/MonthField';
import { formatMoney } from '../../../../lib/format';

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
    <section className="grid gap-2 mt-3 pt-3 [border-top:1px_solid_var(--line)]">
      <div className="grid grid-cols-[1fr_minmax(0,8rem)] items-center gap-2">
        <h2>经营概况</h2>
        <MonthField value={period} onChange={onPeriodChange} />
      </div>
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
      >
        <div className="grid grid-cols-3 gap-y-2 gap-x-2">
          <div className="min-w-0">
            <span className="metric-label">应收</span>
            <strong className="metric-value text-primary">
              {formatMoney(data?.receivable)}
            </strong>
          </div>
          <div className="min-w-0">
            <span className="metric-label">应付</span>
            <strong className="metric-value">
              {formatMoney(data?.payable)}
            </strong>
          </div>
          <div className="min-w-0">
            <span className="metric-label">经营毛利</span>
            <strong className="metric-value">
              {formatMoney(data?.grossProfit)}
            </strong>
          </div>
          <div className="min-w-0">
            <span className="metric-label">出租率</span>
            <strong className="metric-value">
              {data?.occupancy == null
                ? '—'
                : `${Math.round(data.occupancy * 100)}%`}
            </strong>
          </div>
          <div className="min-w-0">
            <span className="metric-label">有效租约</span>
            <strong className="metric-value">
              {data?.effectiveLeaseCount ?? 0} 份
            </strong>
          </div>
          <div className="min-w-0">
            <span className="metric-label">空置天数</span>
            <strong className="metric-value">
              {data?.vacancyDays == null ? '不可用' : `${data.vacancyDays} 天`}
            </strong>
          </div>
        </div>
      </AsyncContent>
    </section>
  );
}
