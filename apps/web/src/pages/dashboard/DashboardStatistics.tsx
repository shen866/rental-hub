import { Button } from 'antd-mobile';
import { HistogramOutline, RightOutline } from 'antd-mobile-icons';
import { useNavigate } from 'react-router-dom';
import type { LedgerOverviewResponseDto } from '@rental-hub/api-client';
import MonthField from '../../components/MonthField';
import { currentMonth, formatMoney } from '../../lib/format';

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
      className="[--metric-label-color:var(--summary-ink)] p-5 [color:var(--summary-ink)]
        [background-image:url(/src/pages/dashboard/apartment-floor-plan.svg),linear-gradient(120deg,color-mix(in_srgb,var(--adm-color-primary)_78%,black),var(--adm-color-primary))] bg-no-repeat bg-right
        bg-size-[min(52%,260px)_auto,cover] rounded-ui-summary shadow-ui-card"
    >
      <div className="flex items-start flex-wrap gap-3">
        <div className="min-w-0 [&_strong]:text-ui-total [&_strong]:font-bold [&_strong]:[overflow-wrap:anywhere] [&_strong]:leading-ui-display">
          <span
            className="block [color:var(--metric-label-color,var(--muted))] text-ui-meta leading-ui-body mb-1
            me-[var(--metric-label-margin-inline-end,0)]"
          >
            {canViewLedger ? `${monthLabel}经营毛利` : '当月实收'}
          </span>
          <strong>
            {formatMoney(canViewLedger ? data?.grossProfit : monthCollected)}
          </strong>
          {canViewLedger && data && data.writeOffLoss > 0 && (
            <small className="block mt-1 text-ui-meta leading-ui-body [overflow-wrap:anywhere]">
              已扣核销损失 {formatMoney(data.writeOffLoss)}
            </small>
          )}
        </div>
        <div className="ms-auto [--adm-button-text-color:var(--summary-ink)]">
          <MonthField
            appearance="borderless"
            value={month}
            onChange={onMonthChange}
          />
        </div>
      </div>
      {canViewLedger && (
        <dl className="grid grid-cols-2 gap-3 [margin:var(--space-16)_0_0] [border-top:1px_solid_var(--summary-divider)] pt-3">
          {metrics.map(({ label, amount, estimate }) => (
            <div key={label}>
              <dt
                className="block [color:var(--metric-label-color,var(--muted))] text-ui-meta leading-ui-body mb-1
                me-[var(--metric-label-margin-inline-end,0)]"
              >
                {monthLabel}
                {label}
              </dt>
              <dd className="m-0">
                <span className="block [color:var(--metric-value-color,inherit)] font-semibold text-ui-body leading-ui-body [overflow-wrap:break-word]">
                  {formatMoney(amount)}
                </span>
                {estimate != null && estimate !== 0 && (
                  <small className="block mt-1 text-ui-meta leading-ui-body [overflow-wrap:anywhere]">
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
          className="[--adm-button-background-color:transparent] [--adm-button-border-color:var(--summary-divider)]
            [--adm-button-text-color:var(--summary-ink)] [--adm-button-border-radius:var(--radius-card)] mt-4
            px-3 font-semibold text-start active:[background-color:rgb(255_255_255_/_12%)]
            focus-visible:[outline:2px_solid_currentColor] focus-visible:[outline-offset:3px]"
          onClick={() => void navigate(`/apartment-operations?period=${month}`)}
        >
          <span className="grid grid-cols-[auto_1fr_auto] items-center gap-2 [&_svg:first-child]:text-[20px] [&_svg:first-child]:text-inherit">
            <HistogramOutline aria-hidden="true" />
            <span>各公寓经营明细</span>
            <RightOutline aria-hidden="true" />
          </span>
        </Button>
      )}
    </section>
  );
}
