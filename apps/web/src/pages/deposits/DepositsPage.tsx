import { InfiniteScroll, Segmented } from 'antd-mobile';
import { useState } from 'react';
import {
  type Deposit,
  type LandlordDeposit,
  depositsControllerList,
  getDepositsControllerListQueryKey,
  landlordDepositsControllerList,
  getLandlordDepositsControllerListQueryKey,
  DepositsControllerListStatus,
} from '@rental-hub/api-client';
import PickerField from '../../components/PickerField/PickerField';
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
  const { user } = useAuth();
  const canTenant = hasPermission(user, 'deposit:view');
  const canLandlord = hasPermission(user, 'master_lease:view');
  const [side, setSide] = useState(canTenant ? 'tenant' : 'landlord');
  const [status, setStatus] = useState<DepositsControllerListStatus | ''>('');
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
    <DetailPageLayout title="押金台账" back="/more">
      {canTenant || canLandlord ? (
        <>
          <div
            className="grid grid-cols-3 gap-y-3 gap-x-2 pt-4 mt-4 [border-top:1px_solid_var(--line)]
            [@media(max-width:360px)]:grid-cols-2
            [@media(max-width:360px)]:[&>:last-child:nth-child(odd)]:col-span-full"
          >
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
          <div className="flex flex-wrap items-center gap-y-1 gap-x-3 min-w-0">
            {canTenant && canLandlord && (
              <Segmented
                aria-label="押金方向"
                options={[
                  { value: 'tenant', label: '租客押金' },
                  { value: 'landlord', label: '房东押金' },
                ]}
                value={side}
                onChange={(value) => setSide(value as typeof side)}
              />
            )}
            <PickerField<typeof status>
              title="筛选状态"
              triggerVariant="text"
              options={[
                { value: '', label: '全部状态' },
                ...Object.values(DepositsControllerListStatus).map((value) => ({
                  value,
                  label: labels[value],
                })),
              ]}
              value={[status]}
              onChange={([next]) => setStatus(next)}
            />
          </div>
          <AsyncContent
            loading={list.isLoading}
            error={list.isFetchNextPageError ? null : list.error}
            empty={!rows.length}
            onRetry={() => void list.refetch()}
          >
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,320px),1fr))] gap-2">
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
                          row.masterLease?.apartment?.name,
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
