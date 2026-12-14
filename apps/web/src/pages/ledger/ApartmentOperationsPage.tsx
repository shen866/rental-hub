import DetailPageLayout from '../../components/DetailPageLayout/DetailPageLayout';
import { ProgressBar } from 'antd-mobile';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLedgerControllerOverview } from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import usePageBack from '../../hooks/usePageBack';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import MonthField from '../../components/MonthField';

import { currentMonth, formatMoney } from '../../lib/format';
import { hasPermission } from '../../lib/permissions';
import ApartmentLedgerRows from './ApartmentLedgerRows';

/** 独立展示所选经营月份的各公寓经营明细及对账入口。 */
export default function ApartmentOperationsPage() {
  const goBack = usePageBack();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();

  const [period, setPeriod] = useState(() => {
    const requestedPeriod = searchParams.get('period') ?? '';
    return /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedPeriod)
      ? requestedPeriod
      : currentMonth();
  });

  const canViewLedger = hasPermission(user, 'ledger:view');
  const overview = useLedgerControllerOverview(
    { period },
    { query: { enabled: canViewLedger } },
  );

  const summary = overview.data?.data;
  const rows = summary?.rows ?? [];
  const amounts = summary
    ? [
        {
          label: '账期应收',
          value: summary.billProgress.receivable,
          color: 'text-income',
        },
        {
          label: '账期应付',
          value: summary.billProgress.payable,
          color: 'text-expense',
        },
        {
          label: '账期已收',
          value: summary.billProgress.received,
          color: 'text-income',
        },
        {
          label: '账期已付',
          value: summary.billProgress.paid,
          color: 'text-expense',
        },
        { label: '剩余待收', value: summary.remaining, color: 'text-income' },
        { label: '当月实收', value: summary.received, color: 'text-income' },
        { label: '当月实付', value: summary.paid, color: 'text-expense' },
      ]
    : [];
  const largestAmount = Math.max(0, ...amounts.map(({ value }) => value));
  const monthField = canViewLedger && (
    <MonthField value={period} onChange={setPeriod} />
  );

  return (
    <DetailPageLayout title="各公寓经营明细" back={() => goBack('/dashboard')}>
      {canViewLedger ? (
        <section>
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2>月度经营</h2>
            <div className="w-fit">{monthField}</div>
          </div>
          {summary && (
            <>
              <div className="[background:var(--summary-gradient)] [color:var(--summary-ink)] p-4 rounded-ui-summary [&_p]:text-ui-meta">
                <p>经营毛利</p>
                <strong className="text-ui-total leading-ui-display font-bold">
                  {formatMoney(summary.grossProfit)}
                </strong>
              </div>
              <dl
                className="[&_dt]:text-ui-meta [margin:var(--space-16)_0_0] p-4 rounded-ui-card border border-solid
                  border-line bg-surface flex flex-wrap [&>div]:flex-[1_0_7rem] [&>div]:min-w-max gap-2
                  [&_dt]:text-muted [&_dd]:whitespace-nowrap [&_dd]:[margin:var(--space-4)_0_0]
                  [&_dd]:font-semibold"
                aria-label="月度金额对比"
              >
                {amounts.map(({ label, value, color }) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd className={color}>{formatMoney(value)}</dd>
                    {value >= 0 && (
                      <ProgressBar
                        aria-hidden="true"
                        className={`[--track-width:4px] [--fill-color:currentColor] mt-2 ${color}`}
                        percent={
                          largestAmount > 0 ? (value / largestAmount) * 100 : 0
                        }
                      />
                    )}
                  </div>
                ))}
              </dl>
              <p className="text-muted text-ui-meta mt-2">
                经营毛利按应收扣除核销损失与应付计算。
              </p>
            </>
          )}
        </section>
      ) : (
        <p className="supporting-text">当前账号没有查看经营明细的权限。</p>
      )}
      {canViewLedger && (
        <AsyncContent
          loading={overview.isLoading}
          error={overview.error}
          empty={rows.length === 0}
          emptyDescription="所选月份暂无公寓经营记录"
          emptyHint="可切换月份查看其他账期"
          onRetry={() => void overview.refetch()}
        >
          <ApartmentLedgerRows key={period} rows={rows} period={period} />
        </AsyncContent>
      )}
    </DetailPageLayout>
  );
}
