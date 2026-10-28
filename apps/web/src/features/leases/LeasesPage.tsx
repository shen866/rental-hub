import { Button, SearchBar, Tabs } from 'antd-mobile';
import { AddOutline, RightOutline } from 'antd-mobile-icons';
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ListState, PageHeader, Status } from '../../components/UI';
import { leaseStatus, useRentalData } from '../../data/RentalDataContext';
import { date, money } from '../../lib/format';
import LeaseForm from './LeaseForm';

export default function LeasesPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const { leases, pendingByLease, loading, error, refresh, retry } =
    useRentalData();
  const tab = params.get('status') ?? '全部';
  const filtered = useMemo(
    () =>
      leases.filter(
        (lease) =>
          `${lease.tenant.name}${lease.tenant.phone}${lease.room.roomNo}${lease.room.apartment.name}`.includes(
            query,
          ) &&
          (tab === '全部' || leaseStatus(lease) === tab),
      ),
    [leases, query, tab],
  );
  return (
    <div className="page standard-page">
      <PageHeader
        eyebrow="LEASE"
        title="租约"
        action={
          <Button
            color="primary"
            size="small"
            onClick={() => setCreateOpen(true)}
          >
            <AddOutline />
            新建租约
          </Button>
        }
      />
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
        {filtered.length} 份租约<span>合同与账务已关联</span>
      </div>
      <ListState
        loading={loading}
        error={error}
        onRetry={() => void retry()}
        empty={!filtered.length}
      />
      <section className="lease-list">
        {filtered.map((lease) => {
          const pending =
            pendingByLease.find((item) => item.leaseId === lease.id)?.pending ??
            0;
          return (
            <button
              type="button"
              className="lease-card"
              key={lease.id}
              onClick={() => void navigate(`/leases/${lease.id}`)}
            >
              <div className="lease-head">
                <div>
                  <strong>{lease.tenant.name}</strong>
                  <span>{lease.tenant.phone}</span>
                </div>
                <Status>{leaseStatus(lease)}</Status>
              </div>
              <h3>
                {lease.room.apartment.name} · {lease.room.roomNo}
              </h3>
              <p className="lease-date">
                {date(lease.startDate)} — {date(lease.endDate)}
              </p>
              <div className="lease-bottom">
                <span>
                  月租 <b>{money(lease.rentAmount)}</b>
                </span>
                <span>
                  {pending > 0 ? (
                    <>
                      待收 <b className="danger-text">{money(pending)}</b>
                    </>
                  ) : (
                    '账单已结清'
                  )}
                </span>
                <RightOutline />
              </div>
            </button>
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
    </div>
  );
}
