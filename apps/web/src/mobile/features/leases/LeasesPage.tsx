import { SearchBar, Tabs } from 'antd-mobile';
import { AddOutline } from 'antd-mobile-icons';
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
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

const tabs = ['履约中', '即将到期', '已到期', '已退租', '草稿', '全部'];

/** 合同管理覆盖活跃、到期、退租和草稿状态，并支持快速收款。 */
export default function LeasesPage() {
  const navigate = useNavigate();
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
          label="发起签约"
          icon={<AddOutline />}
          onClick={() => void navigate('/leases/new')}
        />
      ) : null,
    [can, navigate],
  );
  useHeaderAction(headerAction);
  const tab = params.get('status') ?? '履约中';
  const filtered = useMemo(
    () =>
      leases.filter(
        (lease) =>
          `${lease.ref}${lease.tenant.name}${lease.tenant.phone}${lease.room.roomNo}${lease.room.apartment.name}`.includes(
            query,
          ) &&
          (tab === '全部' ||
            leaseStatus(lease) === tab ||
            (tab === '已退租' && lease.status === 'TERMINATED')),
      ),
    [leases, query, tab],
  );

  return (
    <div className="page standard-page leases-page">
      <Tabs
        className="filter-tabs"
        stretch={false}
        activeKey={tab}
        onChange={(key) => {
          const next = new URLSearchParams(params);
          if (key === '履约中') next.delete('status');
          else next.set('status', key);
          setParams(next);
        }}
      >
        {tabs.map((key) => (
          <Tabs.Tab title={key} key={key} />
        ))}
      </Tabs>
      <SearchBar
        className="soft-search-bar"
        placeholder="搜索租客 / 房号 / 合同编号"
        value={query}
        onChange={setQuery}
      />
      <div className="list-caption">
        {filtered.length} 份合同<span>合同、租约与账务已关联</span>
      </div>
      <ListState
        loading={loading}
        error={error}
        onRetry={() => void retry()}
        empty={!filtered.length}
        emptyText="当前筛选下没有合同"
      />
      <section className="lease-list" aria-label="合同列表">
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
        onSaved={() => void refresh()}
      />
      <PaymentSheet bill={payingBill} onClose={() => setPayingBill(null)} />
    </div>
  );
}
