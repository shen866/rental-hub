import { EnvironmentOutline, RightOutline } from 'antd-mobile-icons';
import type { ApartmentPeriodResultDto } from '@rental-hub/api-client';
import ActionCard from '../../components/ActionCard';
import { formatMoney, formatPercent } from '../../lib/format';

/** 公寓经营卡片聚合经营月份核心指标，并进入单公寓对账。 */
export default function ApartmentLedgerCard({
  row,
  name,
  period,
  onOpen,
}: {
  row: ApartmentPeriodResultDto;
  name: string;
  period: string;
  onOpen: () => void;
}) {
  return (
    <ActionCard
      className="inline-full card-frame border border-solid border-line rounded-ui-card shadow-ui-card"
      bodyClassName="py-3 px-4"
      aria-label={`${name} ${period}经营明细`}
      aria-haspopup="dialog"
      onView={onOpen}
    >
      <article>
        <header className="flex items-start gap-2 text-muted">
          <span className="grid flex-none inline-8 block-8 place-items-center rounded-[11px] bg-surface-info text-primary text-[18px]">
            <EnvironmentOutline aria-hidden="true" />
          </span>
          <div className="text-ink flex-1 min-inline-0 [&_p]:mbs-1 [&_p]:text-muted [&_p]:text-ui-meta [&_p]:leading-ui-body">
            <h3>{name}</h3>
            <p>
              {row.effectiveLeaseCount ?? 0} 份有效租约 · 已租
              {row.occupiedRoomCount ?? 0}/{row.totalRoomCount ?? 0} 间
            </p>
          </div>
          <RightOutline aria-hidden="true" />
        </header>
        <div
          className="max-lg:grid-cols-[repeat(auto-fit,minmax(min(100%,128px),1fr))] max-lg:[&>:nth-child(3)]:col-span-full
          max-lg:[&>:nth-child(3)]:row-start-1 max-lg:[&>:nth-child(3)_strong]:text-ui-metric
          max-lg:[&>:nth-child(3)_strong]:leading-ui-display grid grid-cols-3 gap-y-3 gap-x-2 pt-4 mt-4
          [border-top:1px_solid_var(--line)] [@media(max-width:360px)]:grid-cols-2
          [@media(max-width:360px)]:[&>:last-child:nth-child(odd)]:col-span-full"
        >
          {[
            { label: '应收', value: formatMoney(row.receivable) },
            { label: '应付', value: formatMoney(row.payable) },
            { label: '毛利', value: formatMoney(row.grossProfit) },
            { label: '出租率', value: formatPercent(row.occupancy) },
            {
              label: '空置成本',
              value:
                row.vacancyCost == null
                  ? '不可用'
                  : formatMoney(row.vacancyCost),
            },
          ].map(({ label, value }) => (
            <div className="min-w-0" key={label}>
              <span
                className="block [color:var(--metric-label-color,var(--muted))] text-ui-meta leading-ui-body mb-1
                me-[var(--metric-label-margin-inline-end,0)]"
              >
                {label}
              </span>
              <strong className="block [color:var(--metric-value-color,inherit)] font-semibold text-ui-body leading-ui-body [overflow-wrap:break-word]">
                {value}
              </strong>
            </div>
          ))}
        </div>
      </article>
    </ActionCard>
  );
}
