import { SearchBar, Tabs } from 'antd-mobile';
import { AddOutline } from 'antd-mobile-icons';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Bill } from '@rental-hub/api-client';
import { ListState } from '../../components/UI';
import HeaderIconButton from '../../components/HeaderIconButton';
import { useHeaderAction } from '../../components/AppHeaderContext';
import {
  leaseStatus,
  outstanding,
  useRentalData,
} from '../../data/RentalDataContext';
import LeaseCard from './LeaseCard';
import LeaseForm from './LeaseForm';
import PaymentSheet from '../bills/PaymentSheet';
import { PERMISSIONS, usePermission } from '../../auth/permissions';
import { useUrlParam } from '../../hooks/useUrlParam';

const activeStatuses = ['ACTIVE', 'TERMINATING', 'EXPIRED'];

export default function LeasesPage() {
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useUrlParam('keyword');
  const [createOpen, setCreateOpen] = useState(
    () => params.get('create') === '1',
  );
  const [payingBill, setPayingBill] = useState<Bill | null>(null);
  const { leases, bills, pendingByLease, loading, error, refresh, retry } =
    useRentalData();
  const can = usePermission();
  const headerAction = useMemo(
    () =>
      can(PERMISSIONS.leaseManage) ? (
        <HeaderIconButton
          label="新建租约"
          icon={<AddOutline />}
          onClick={() => setCreateOpen(true)}
        />
      ) : null,
    [can],
  );
  useHeaderAction(headerAction);
  const tab = params.get('status') ?? '全部';
  const filtered = useMemo(
    () =>
      leases.filter(
        (lease) =>
          activeStatuses.includes(lease.status) &&
          `${lease.tenant.name}${lease.tenant.phone}${lease.room.roomNo}${lease.room.apartment.name}`.includes(
            query,
          ) &&
          (tab === '全部' || leaseStatus(lease) === tab),
      ),
    [leases, query, tab],
  );

  return (
    <div className="page standard-page leases-page">
      <SearchBar
        className="soft-search-bar"
        placeholder="搜索租客、手机号或房间"
        value={query}
        onChange={setQuery}
      />
      <Tabs
        className="soft-tabs"
        stretch={false}
        activeKey={tab}
        onChange={(key) => setParams(key === '全部' ? {} : { status: key })}
      >
        {['全部', '履约中', '即将到期', '退租中'].map((key) => (
          <Tabs.Tab title={key} key={key} />
        ))}
      </Tabs>
      <div className="list-caption">
        {filtered.length} 份活跃租约<span>租约与账务已关联</span>
      </div>
      <ListState
        loading={loading}
        error={error}
        onRetry={() => void retry()}
        empty={!filtered.length}
        emptyText="当前筛选下没有活跃租约"
      />
      <section className="lease-list" aria-label="活跃租约">
        {filtered.map((lease) => {
          const pending =
            pendingByLease.find((item) => item.leaseId === lease.id)?.pending ??
            0;
          const bill = bills.find(
            (item) => item.leaseId === lease.id && outstanding(item) > 0,
          );
          return (
            <LeaseCard
              key={lease.id}
              lease={lease}
              pending={pending}
              bill={bill}
              onPay={setPayingBill}
            />
          );
        })}
      </section>
      <LeaseForm
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={() => {
          void refresh();
        }}
      />
      <PaymentSheet bill={payingBill} onClose={() => setPayingBill(null)} />
    </div>
  );
}
