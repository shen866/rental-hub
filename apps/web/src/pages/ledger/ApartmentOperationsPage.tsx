import usePageState from '../../hooks/usePageState';
import DetailPageLayout from '../../components/DetailPageLayout/DetailPageLayout';
import { Card } from 'antd-mobile';
import { useSearchParams } from 'react-router-dom';
import { useLedgerControllerOverview } from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import usePageBack from '../../hooks/usePageBack';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import MonthField from '../../components/MonthField';

import { currentMonth, formatMoney } from '../../lib/format';
import { hasPermission } from '../../lib/permissions';
import OperatingCashList from './OperatingCashList';
import ApartmentLedgerRows from './ApartmentLedgerRows';

/** 独立展示所选经营月份的各公寓经营明细及对账入口。 */
export default function ApartmentOperationsPage() {
  const goBack = usePageBack();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();

  const [period, setPeriod] = usePageState('period', () => {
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
  const monthField = canViewLedger && (
    <MonthField value={period} onChange={setPeriod} />
  );

  return (
    <DetailPageLayout
      inShell
      title={'本公寓经营明细'}
      back={() => goBack('/dashboard')}
    >
      {canViewLedger ? (
        <section>
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2>月度经营</h2>
            <div className="w-fit">{monthField}</div>
          </div>
          {summary && (
            <>
              <div className="[background:var(--summary-gradient)] [color:var(--summary-ink)] p-4 rounded-ui-summary text-ui-meta tabular-nums">
                <p>经营毛利 · 按经营归属月</p>
                <strong className="text-ui-total leading-ui-display font-bold">
                  {formatMoney(summary.grossProfit)}
                </strong>
                <dl className="summary-amounts">
                  <div>
                    <dt>经营应收</dt>
                    <dd>{formatMoney(summary.receivable)}</dd>
                  </div>
                  <div>
                    <dt>核销损失</dt>
                    <dd>{formatMoney(summary.writeOffLoss)}</dd>
                  </div>
                  <div>
                    <dt>经营应付</dt>
                    <dd>{formatMoney(summary.payable)}</dd>
                  </div>
                </dl>
              </div>
              <div className="grid gap-3 mt-3 md:grid-cols-2 tabular-nums [&_dl]:m-0 [&_dl]:grid [&_dl]:gap-y-3 [&_dl>div]:flex [&_dl>div]:flex-wrap [&_dl>div]:gap-x-3 [&_dl>div]:justify-between [&_dt]:text-muted [&_dd]:m-0 [&_dd]:font-semibold">
                <Card className="card-frame" title="账期收付进度">
                  <p className="supporting-text mb-3">
                    按账单归属期间核对收付进度，与资金实际发生月份可能不同。
                  </p>
                  <dl>
                    <div>
                      <dt>账期应收</dt>
                      <dd>{formatMoney(summary.billProgress.receivable)}</dd>
                    </div>
                    <div>
                      <dt>账期已收</dt>
                      <dd className="text-income">
                        {formatMoney(summary.billProgress.received)}
                      </dd>
                    </div>
                    <div>
                      <dt>剩余待收</dt>
                      <dd>{formatMoney(summary.remaining)}</dd>
                    </div>
                    <div className="border-0 border-t border-solid border-line pt-3">
                      <dt>账期应付</dt>
                      <dd>{formatMoney(summary.billProgress.payable)}</dd>
                    </div>
                    <div>
                      <dt>账期已付</dt>
                      <dd className="text-expense">
                        {formatMoney(summary.billProgress.paid)}
                      </dd>
                    </div>
                  </dl>
                </Card>
                <Card className="card-frame" title="当月现金收付">
                  <dl>
                    <div>
                      <dt>当月实收</dt>
                      <dd className="text-income">
                        {formatMoney(summary.received)}
                      </dd>
                    </div>
                    <div>
                      <dt>当月实付</dt>
                      <dd className="text-expense">
                        {formatMoney(summary.paid)}
                      </dd>
                    </div>
                  </dl>
                  <p className="mt-3 text-muted text-ui-meta">
                    按款项实际发生日期统计，含跨账期收付，不含押金。
                  </p>
                </Card>
              </div>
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
      {canViewLedger && <OperatingCashList key={period} period={period} />}
    </DetailPageLayout>
  );
}
