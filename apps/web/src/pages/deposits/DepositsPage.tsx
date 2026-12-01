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
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent';
import CardListLoader from '../../components/CardListLoader';
import ModuleHeader from '../../components/ModuleHeader';
import EntityMetrics from '../../components/EntityMetrics';
import StatusFilter from '../../components/StatusFilter';
import ViewSwitch from '../../components/ViewSwitch';
import useCardList from '../../hooks/useCardList';
import { formatMoney } from '../../lib/format';
import {
  landlordDepositStatusLabels,
  tenantDepositStatusLabels,
} from '../../lib/labels';
import { hasPermission } from '../../lib/permissions';
import styles from '../../styles/layout.module.css';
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
    <div className={styles.page}>
      <ModuleHeader module="finance" />
      {canTenant || canLandlord ? (
        <>
          <EntityMetrics
            items={[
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
            ]}
          />
          <div className={styles.listFilters}>
            {canTenant && canLandlord && (
              <ViewSwitch
                label="押金方向"
                value={side}
                options={[
                  { value: 'tenant', label: '租客押金' },
                  { value: 'landlord', label: '房东押金' },
                ]}
                onChange={setSide}
              />
            )}
            <StatusFilter<typeof status>
              value={status}
              onChange={setStatus}
              options={[
                { value: '', label: '全部状态' },
                ...Object.values(DepositsControllerListStatus).map((value) => ({
                  value,
                  label: labels[value],
                })),
              ]}
            />
          </div>
          <AsyncContent
            loading={list.isLoading}
            error={list.isFetchNextPageError ? null : list.error}
            empty={!rows.length}
            onRetry={() => void list.refetch()}
          >
            <div className={styles.entityList}>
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
          <CardListLoader query={list} />
        </>
      ) : (
        <p>当前账号没有查看押金的权限。</p>
      )}
    </div>
  );
}
