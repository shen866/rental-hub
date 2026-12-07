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
      className="inline-full card-frame"
      aria-label={`${name} ${period}经营明细`}
      aria-haspopup="dialog"
      onView={onOpen}
    >
      <article>
        <header className="flex items-start gap-2 text-muted">
          <span className="record-icon">
            <EnvironmentOutline aria-hidden="true" />
          </span>
          <div className="text-ink record-identity">
            <h3>{name}</h3>
            <p>
              {row.effectiveLeaseCount ?? 0} 份有效租约 · 已租
              {row.occupiedRoomCount ?? 0}/{row.totalRoomCount ?? 0} 间
            </p>
          </div>
          <RightOutline aria-hidden="true" />
        </header>
        <div
          className="max-lg:[--metric-columns:repeat(auto-fit,minmax(min(100%,128px),1fr))] max-lg:[&>:nth-child(3)]:col-span-full
          max-lg:[&>:nth-child(3)]:row-start-1 max-lg:[&>:nth-child(3)_strong]:text-ui-metric
          max-lg:[&>:nth-child(3)_strong]:leading-ui-display metric-grid"
        >
          {[
            {
              label: '应收',
              color: 'text-income',
              value: formatMoney(row.receivable),
            },
            {
              label: '应付',
              color: 'text-expense',
              value: formatMoney(row.payable),
            },
            { label: '毛利', value: formatMoney(row.grossProfit) },
            { label: '出租率', value: formatPercent(row.occupancy) },
            {
              label: '空置成本',
              value:
                row.vacancyCost == null
                  ? '不可用'
                  : formatMoney(row.vacancyCost),
            },
          ].map(({ label, value, color }) => (
            <div className="min-w-0" key={label}>
              <span className="metric-label">{label}</span>
              <strong className={`metric-value ${color ?? ''}`}>{value}</strong>
            </div>
          ))}
        </div>
      </article>
    </ActionCard>
  );
}
