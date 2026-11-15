import ModuleNav from '../components/ModuleNav';
import { Tabs } from 'antd-mobile';
import { useState } from 'react';
import {
  useDepositsControllerList,
  useLandlordDepositsControllerList,
  type Deposit,
  type DepositTransaction,
  type LandlordDeposit,
  type LandlordDepositTransaction,
} from '@rental-hub/api-client';
import AsyncContent from '../components/AsyncContent';
import Section from '../components/Section';
import StatusTag from '../components/StatusTag';
import PageHeader from '../components/PageHeader';
import { formatDate, formatDateTime, formatMoney } from '../lib/format';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';

const statusLabels: Record<string, string> = {
  UNPAID: '待支付',
  PARTIAL: '部分支付',
  PAID: '已支付',
  REFUNDED: '已退回',
  DEDUCTED: '已扣除',
  ACTIVE: '有效',
  CLOSED: '已结清',
};

/** 展示租客押金和房东押金台账及各自的资金流水。 */
export default function DepositsPage() {
  const pageHeader = <PageHeader title={'押金台账'} />;
  const { user } = useAuth();
  const canViewTenant = hasPermission(user, 'deposit:view');
  const canViewLandlord = hasPermission(user, 'master_lease:view');
  const [tab, setTab] = useState(canViewTenant ? 'tenant' : 'landlord');
  const tenant = useDepositsControllerList(
    { page: 1, pageSize: 100 },
    { query: { enabled: canViewTenant && tab === 'tenant' } },
  );
  const landlord = useLandlordDepositsControllerList(
    { page: 1, pageSize: 100 },
    { query: { enabled: canViewLandlord && tab === 'landlord' } },
  );
  const active = tab === 'tenant' ? tenant : landlord;
  const items = (active.data?.data.items ?? []) as (
    Deposit | LandlordDeposit
  )[];
  const total = active.data?.data.total ?? 0;

  if (!canViewTenant && !canViewLandlord) {
    return (
      <div className="page">
        {pageHeader}
        <ModuleNav module="finance" />
        <Section title="押金台账">
          <p className="empty-hint">当前账号没有查看押金台账的权限。</p>
        </Section>
      </div>
    );
  }

  return (
    <div className="page">
      {pageHeader}
      <ModuleNav module="finance" />
      <Section
        title="押金台账"
        extra={<span className="metric-label">{total} 笔</span>}
      >
        <Tabs activeKey={tab} onChange={setTab}>
          {canViewTenant && <Tabs.Tab title="租客押金" key="tenant" />}
          {canViewLandlord && <Tabs.Tab title="房东押金" key="landlord" />}
        </Tabs>
        <AsyncContent
          loading={active.isLoading}
          error={active.error}
          empty={!items.length}
          onRetry={() => void active.refetch()}
        >
          <div className="record-list">
            {items.map((item) => {
              const transactions = item.transactions as (
                DepositTransaction | LandlordDepositTransaction
              )[];
              const leaseLabel =
                tab === 'tenant'
                  ? `${'lease' in item ? (item.lease.room?.apartment?.name ?? '') : ''} ${'lease' in item ? (item.lease.room?.roomNo ?? '') : ''} · ${'lease' in item ? (item.lease.tenant?.name ?? '') : ''}`
                  : `${'masterLease' in item ? (item.masterLease.apartment?.name ?? '') : ''} · ${'masterLease' in item ? (item.masterLease.landlord?.name ?? '') : ''}`;
              return (
                <article className="record-row" key={item.id}>
                  <div className="record-row-main">
                    <div>
                      <div className="record-row-title">{leaseLabel}</div>
                      <div className="record-row-description">
                        押金 {formatMoney(item.amount)} · 已付{' '}
                        {formatMoney(item.paidAmount)}
                      </div>
                      <div className="record-row-description">
                        已退 {formatMoney(item.refundedAmount)} · 已扣{' '}
                        {formatMoney(item.deductedAmount)}
                      </div>
                    </div>
                    <StatusTag
                      status={item.status}
                      label={statusLabels[item.status] ?? item.status}
                    />
                  </div>
                  {transactions.length > 0 && (
                    <div className="record-list nested-record-list">
                      {transactions.map((transaction) => (
                        <div className="record-row" key={transaction.id}>
                          <div className="record-row-main">
                            <span>{transaction.type}</span>
                            <strong>{formatMoney(transaction.amount)}</strong>
                          </div>
                          <div className="record-row-description">
                            {formatDateTime(
                              'paidAt' in transaction
                                ? transaction.paidAt
                                : transaction.createdAt,
                            )}
                            {transaction.note ? ` · ${transaction.note}` : ''}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="record-row-description">
                    建档于 {formatDate(item.createdAt)}
                  </div>
                </article>
              );
            })}
          </div>
        </AsyncContent>
      </Section>
    </div>
  );
}
