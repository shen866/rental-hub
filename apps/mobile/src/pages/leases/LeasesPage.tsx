import EntityPicker from '../../components/EntityPicker';
import PageHeader from '../../components/PageHeader';
import ModuleNav from '../../components/ModuleNav';
import { Button, SearchBar, Tabs } from 'antd-mobile';
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  useApartmentsControllerListOptions,
  useBillsControllerPendingByLease,
  useLeasesControllerList,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import EntityCard from '../../components/EntityCard';
import StatusTag from '../../components/StatusTag';
import { leaseStatusLabels } from '../../lib/labels';
import { formatDate, formatMoney } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import Section from '../../components/Section';
import {
  leaseSegments,
  matchesLeaseSegment,
  type LeaseSegment,
} from '../../lib/lease';

/** 合同列表支持按公寓和履约状态组合筛选。 */
export default function LeasesPage() {
  const { user } = useAuth();
  const canView = hasPermission(user, 'lease:view');
  const canManage = hasPermission(user, 'lease:manage');
  const canViewRooms = hasPermission(user, 'room:view');
  const canViewApartments = hasPermission(user, 'apartment:view');
  const canViewBills = hasPermission(user, 'bill:view');
  const canManageBills = hasPermission(user, 'bill:manage');
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const initial = params.get('status') ?? 'ALL';
  const [segment, setSegment] = useState<LeaseSegment>(
    leaseSegments.some((tab) => tab.key === initial)
      ? (initial as LeaseSegment)
      : 'ALL',
  );
  const [keyword, setKeyword] = useState('');
  const [apartmentId, setApartmentId] = useState<string[]>([]);
  const query = useLeasesControllerList(
    { pageSize: 1000 },
    { query: { enabled: canView } },
  );
  const apartments = useApartmentsControllerListOptions(
    { pageSize: 1000 },
    { query: { enabled: canViewApartments } },
  );
  const pendingByLease = useBillsControllerPendingByLease({
    query: { enabled: canViewBills },
  });
  const pendingMap = useMemo(
    () =>
      new Map(
        (pendingByLease.data?.data ?? []).map((item) => [item.leaseId, item]),
      ),
    [pendingByLease.data],
  );
  const apartmentLeases = useMemo(
    () =>
      (query.data?.data.items ?? []).filter(
        (lease) =>
          !apartmentId[0] || lease.room?.apartmentId === apartmentId[0],
      ),
    [query.data, apartmentId],
  );
  const segmentCounts = useMemo(
    () =>
      new Map(
        leaseSegments.map((tab) => [
          tab.key,
          apartmentLeases.filter((lease) => matchesLeaseSegment(lease, tab.key))
            .length,
        ]),
      ),
    [apartmentLeases],
  );
  const leases = useMemo(
    () =>
      apartmentLeases.filter((lease) => {
        if (!matchesLeaseSegment(lease, segment)) return false;
        const value = keyword.trim();
        return (
          !value ||
          (lease.room?.roomNo ?? '').includes(value) ||
          (lease.room?.apartment?.name ?? '').includes(value) ||
          (lease.tenant?.name ?? '').includes(value)
        );
      }),
    [apartmentLeases, keyword, segment],
  );
  const options = (apartments.data?.data.items ?? []).map((item) => ({
    label: item.name,
    value: item.id,
  }));

  return (
    <div className="page">
      <PageHeader title="租务" />
      <ModuleNav module="rental" />
      <div className="page-title">
        <strong>租约</strong>
        {canManage && canViewRooms && (
          <Button
            size="small"
            color="primary"
            onClick={() => void navigate('/leases/new')}
          >
            新建租约
          </Button>
        )}
      </div>
      {!canView ? (
        <Section title="租约">
          {canManage && canViewRooms ? (
            <p className="empty-hint">
              当前账号可新建租约，但没有查看现有租约的权限。
            </p>
          ) : (
            <p className="empty-hint">当前账号没有查看租约的权限。</p>
          )}
        </Section>
      ) : (
        <>
          {canViewBills && pendingByLease.error && (
            <Section title="待收汇总">
              <p className="empty-hint">待收数据加载失败。</p>
              <Button
                size="small"
                onClick={() => void pendingByLease.refetch()}
              >
                重试
              </Button>
            </Section>
          )}
          <div className="filter-panel">
            <SearchBar
              className="mobile-search"
              placeholder="搜索房间号、公寓或租客"
              value={keyword}
              onChange={setKeyword}
            />
            {canViewApartments && (
              <EntityPicker
                title="公寓"
                placeholder="全部公寓"
                clearable
                loading={apartments.isLoading}
                error={apartments.error}
                onRetry={() => void apartments.refetch()}
                options={options}
                value={apartmentId}
                onChange={(value) => setApartmentId(value)}
              />
            )}
            <Tabs
              className="mobile-tabs"
              activeKey={segment}
              onChange={(key) => {
                setSegment(key as LeaseSegment);
                setParams(key === 'ALL' ? {} : { status: key }, {
                  replace: true,
                });
              }}
            >
              {leaseSegments.map((tab) => (
                <Tabs.Tab
                  key={tab.key}
                  title={`${tab.label} ${segmentCounts.get(tab.key) ?? 0}`}
                />
              ))}
            </Tabs>
          </div>
          <AsyncContent
            loading={query.isLoading}
            error={query.error}
            empty={!leases.length}
            onRetry={() => void query.refetch()}
          >
            <div>
              {leases.map((lease) => (
                <EntityCard
                  key={lease.id}
                  title={`${lease.room?.apartment?.name ?? ''} ${lease.room?.roomNo ?? ''}`}
                  subtitle={`${lease.tenant?.name ?? '未知租客'} · ${lease.ref}`}
                  status={
                    <StatusTag
                      status={lease.status}
                      label={leaseStatusLabels[lease.status]}
                    />
                  }
                  onClick={() => void navigate(`/leases/${lease.id}`)}
                  ariaLabel={`查看合同${lease.ref}`}
                >
                  {canViewBills && pendingMap.get(lease.id) && (
                    <div className="record-row-description">
                      待收 {formatMoney(pendingMap.get(lease.id)?.pending)}
                      {pendingMap.get(lease.id)?.hasOverdue
                        ? ` · 已逾期 ${pendingMap.get(lease.id)?.overdueDays ?? 0} 天`
                        : ''}
                    </div>
                  )}
                  <div className="entity-metrics">
                    <div className="metric">
                      <span className="metric-label">每期租金</span>
                      <strong className="metric-value">
                        {formatMoney(lease.rentAmount)}
                      </strong>
                    </div>
                    <div className="metric">
                      <span className="metric-label">起租日期</span>
                      <strong className="metric-value">
                        {formatDate(lease.startDate)}
                      </strong>
                    </div>
                    <div className="metric">
                      <span className="metric-label">到期日期</span>
                      <strong className="metric-value">
                        {lease.endDate ? formatDate(lease.endDate) : '不定期'}
                      </strong>
                    </div>
                  </div>
                  {canManageBills &&
                    [
                      'ACTIVE',
                      'RENEWING',
                      'PENDING_CHECKOUT',
                      'TERMINATED',
                    ].includes(lease.status) &&
                    (pendingMap.get(lease.id)?.collectible ?? 0) > 0 && (
                      <div className="card-actions">
                        <Button
                          size="small"
                          color="primary"
                          fill="outline"
                          onClick={(event) => {
                            event.stopPropagation();
                            void navigate(
                              `/bills?leaseId=${lease.id}&collect=1`,
                            );
                          }}
                        >
                          去收款 ·{' '}
                          {formatMoney(pendingMap.get(lease.id)?.collectible)}
                        </Button>
                      </div>
                    )}
                </EntityCard>
              ))}
            </div>
          </AsyncContent>
        </>
      )}
    </div>
  );
}
