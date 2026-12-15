import usePageState from '../../hooks/usePageState';
import { Card, InfiniteScroll, Segmented, Tabs } from 'antd-mobile';
import {
  type Deposit,
  type LandlordDeposit,
  depositsControllerList,
  getDepositsControllerListQueryKey,
  landlordDepositsControllerList,
  getLandlordDepositsControllerListQueryKey,
  DepositsControllerListStatus,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';

import AsyncContent from '../../components/AsyncContent/AsyncContent';
import DetailPageLayout from '../../components/DetailPageLayout/DetailPageLayout';
import useCardList from '../../hooks/useCardList';
import { formatMoney } from '../../lib/format';
import {
  landlordDepositStatusLabels,
  tenantDepositStatusLabels,
} from '../../lib/labels';
import { hasPermission } from '../../lib/permissions';
import DepositCard from './DepositCard';

/** 汇总已加载记录的押金可用额，分页追加时同步更新。 */
function balance(
  rows: {
    paidAmount: number;
    deductedAmount: number;
    refundedAmount: number;
  }[],
) {
  return rows.reduce(
    (sum, row) =>
      sum + row.paidAmount - row.deductedAmount - row.refundedAmount,
    0,
  );
}

/** 租客和房东押金分别使用其权限、状态词汇与查询。 */
export default function DepositsPage() {
  const { user, apartment } = useAuth();
  const canTenant = hasPermission(user, 'deposit:view');
  const canLandlord = hasPermission(user, 'master_lease:view');
  const [side, setSide] = usePageState(
    'side',
    canTenant ? 'tenant' : 'landlord',
  );
  const [status, setStatus] = usePageState<DepositsControllerListStatus | ''>(
    'status',
    '',
  );
  const params = { status: status || undefined, pageSize: 100 };
  const tenants = useCardList(
    depositsControllerList,
    getDepositsControllerListQueryKey,
    params,
    { query: { enabled: canTenant } },
  );
  const landlords = useCardList(
    landlordDepositsControllerList,
    getLandlordDepositsControllerListQueryKey,
    params,
    { query: { enabled: canLandlord } },
  );
  const list = side === 'tenant' ? tenants : landlords;
  const rows: (Deposit | LandlordDeposit)[] =
    side === 'tenant'
      ? (tenants.data?.data.items ?? [])
      : (landlords.data?.data.items ?? []);
  const labels =
    side === 'tenant' ? tenantDepositStatusLabels : landlordDepositStatusLabels;
  const tenantTotal = balance(tenants.data?.data.items ?? []);
  const landlordTotal = balance(landlords.data?.data.items ?? []);
  // 仅当相应方向的全部记录到齐时显示总额。
  const tenantComplete = canTenant && tenants.isSuccess && !tenants.hasNextPage;
  const landlordComplete =
    canLandlord && landlords.isSuccess && !landlords.hasNextPage;
  return (
    <DetailPageLayout inShell title="押金台账" back="/more">
      {canTenant || canLandlord ? (
        <>
          <Card className="card-frame">
            <h2 className="section-heading">
              {status ? labels[status] + ' · ' : ''}押金余额
            </h2>
            <dl className="m-0 flex flex-wrap gap-3">
              {[
                ...(canTenant
                  ? [
                      {
                        label: '租客押金可用额',
                        value: tenantComplete ? formatMoney(tenantTotal) : '—',
                      },
                    ]
                  : []),
                ...(canLandlord
                  ? [
                      {
                        label: '房东押金可用额',
                        value: landlordComplete
                          ? formatMoney(landlordTotal)
                          : '—',
                      },
                    ]
                  : []),
                ...(canTenant && canLandlord
                  ? [
                      {
                        label: '押金净头寸',
                        value:
                          tenantComplete && landlordComplete
                            ? formatMoney(tenantTotal - landlordTotal)
                            : '—',
                      },
                    ]
                  : []),
              ].map(({ label, value }) => (
                <div key={label} className="flex-[1_0_7rem] min-w-max">
                  <dt className="metric-label">{label}</dt>
                  <dd className="text-lg font-semibold tabular-nums m-0 whitespace-nowrap">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="supporting-text mt-2">
              {(canTenant && !tenantComplete) ||
              (canLandlord && !landlordComplete)
                ? '对应方向的记录全部加载后显示余额。'
                : '租客押金与房东押金单独核对，不计入经营收支。'}
            </p>
          </Card>
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            {canTenant && canLandlord && (
              <Segmented
                className="view-switch"
                aria-label="押金方向"
                options={[
                  { value: 'tenant', label: '租客押金' },
                  { value: 'landlord', label: '房东押金' },
                ]}
                value={side}
                onChange={(value) => setSide(value as typeof side)}
              />
            )}
            <Tabs
              aria-label="押金状态"
              className="content-tabs w-full min-w-0 lg:w-auto"
              activeLineMode="fixed"
              activeKey={status || 'ALL'}
              onChange={(key) =>
                setStatus(
                  Object.values(DepositsControllerListStatus).find(
                    (value) => value === key,
                  ) ?? '',
                )
              }
            >
              <Tabs.Tab key="ALL" className="tab-item" title="全部" />
              {Object.values(DepositsControllerListStatus).map((value) => (
                <Tabs.Tab
                  className="tab-item"
                  key={value}
                  title={labels[value]}
                />
              ))}
            </Tabs>
          </div>
          <AsyncContent
            loading={list.isLoading}
            error={list.isFetchNextPageError ? null : list.error}
            empty={!rows.length}
            emptyDescription={
              status
                ? '当前状态下没有押金记录'
                : side === 'tenant'
                  ? '暂无租客押金记录'
                  : '暂无房东押金记录'
            }
            onClear={status ? () => setStatus('') : undefined}
            onRetry={() => void list.refetch()}
          >
            <div className="card-grid">
              {rows.map((row) => (
                <DepositCard
                  key={row.id}
                  deposit={row}
                  subject={
                    'leaseId' in row
                      ? [row.lease?.room?.roomNo, row.lease?.tenant?.name]
                          .filter(Boolean)
                          .join(' · ') || row.leaseId
                      : [
                          !apartment && row.masterLease?.apartment?.name,
                          row.masterLease?.landlord?.name,
                        ]
                          .filter(Boolean)
                          .join(' · ') || row.masterLeaseId
                  }
                />
              ))}
            </div>
          </AsyncContent>
          {!!list.data?.data.items.length && (
            <InfiniteScroll
              key={list.listKey}
              hasMore={list.hasNextPage}
              loadMore={list.loadMore}
            />
          )}
        </>
      ) : (
        <p>当前账号没有查看押金的权限。</p>
      )}
    </DetailPageLayout>
  );
}
