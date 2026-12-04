import { useLedgerControllerApartmentPeriod } from '@rental-hub/api-client';
import AsyncContent from '../../../../components/AsyncContent/AsyncContent';
import MonthField from '../../../../components/MonthField/MonthField';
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
            <span
              className="block [color:var(--metric-label-color,var(--muted))] text-ui-meta leading-ui-body mb-1
              me-[var(--metric-label-margin-inline-end,0)]"
            >
              应收
            </span>
            <strong
              className="block [color:var(--metric-value-color,inherit)] font-semibold text-ui-body leading-ui-body
              [overflow-wrap:break-word] text-primary"
            >
              {formatMoney(data?.receivable)}
            </strong>
          </div>
          <div className="min-w-0">
            <span
              className="block [color:var(--metric-label-color,var(--muted))] text-ui-meta leading-ui-body mb-1
              me-[var(--metric-label-margin-inline-end,0)]"
            >
              应付
            </span>
            <strong className="block [color:var(--metric-value-color,inherit)] font-semibold text-ui-body leading-ui-body [overflow-wrap:break-word]">
              {formatMoney(data?.payable)}
            </strong>
          </div>
          <div className="min-w-0">
            <span
              className="block [color:var(--metric-label-color,var(--muted))] text-ui-meta leading-ui-body mb-1
              me-[var(--metric-label-margin-inline-end,0)]"
            >
              经营毛利
            </span>
            <strong className="block [color:var(--metric-value-color,inherit)] font-semibold text-ui-body leading-ui-body [overflow-wrap:break-word]">
              {formatMoney(data?.grossProfit)}
            </strong>
          </div>
          <div className="min-w-0">
            <span
              className="block [color:var(--metric-label-color,var(--muted))] text-ui-meta leading-ui-body mb-1
              me-[var(--metric-label-margin-inline-end,0)]"
            >
              出租率
            </span>
            <strong className="block [color:var(--metric-value-color,inherit)] font-semibold text-ui-body leading-ui-body [overflow-wrap:break-word]">
              {data?.occupancy == null
                ? '—'
                : `${Math.round(data.occupancy * 100)}%`}
            </strong>
          </div>
          <div className="min-w-0">
            <span
              className="block [color:var(--metric-label-color,var(--muted))] text-ui-meta leading-ui-body mb-1
              me-[var(--metric-label-margin-inline-end,0)]"
            >
              有效租约
            </span>
            <strong className="block [color:var(--metric-value-color,inherit)] font-semibold text-ui-body leading-ui-body [overflow-wrap:break-word]">
              {data?.effectiveLeaseCount ?? 0} 份
            </strong>
          </div>
          <div className="min-w-0">
            <span
              className="block [color:var(--metric-label-color,var(--muted))] text-ui-meta leading-ui-body mb-1
              me-[var(--metric-label-margin-inline-end,0)]"
            >
              空置天数
            </span>
            <strong className="block [color:var(--metric-value-color,inherit)] font-semibold text-ui-body leading-ui-body [overflow-wrap:break-word]">
              {data?.vacancyDays == null ? '不可用' : `${data.vacancyDays} 天`}
            </strong>
          </div>
        </div>
      </AsyncContent>
    </section>
  );
}
