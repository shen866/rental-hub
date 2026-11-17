import EntityPicker from '../../components/EntityPicker';
import ModuleHeader from '../../components/ModuleHeader';
import { Button } from 'antd-mobile';
import { SearchBar, Tabs } from '../../components/FieldControls';
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  useApartmentsControllerListOptions,
  useBillsControllerPendingByLease,
  useLeasesControllerList,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import EntityCard from '../../components/EntityCard';
import EntityMetrics from '../../components/EntityMetrics';
import StatusTag from '../../components/StatusTag';
import { leaseStatusLabels } from '../../lib/labels';
import { formatDate, formatMoney } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import Section from '../../components/Section';
import layoutStyles from '../../styles/layout.module.css';
import recordStyles from '../../styles/record.module.css';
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
  const canFilterByApartment = canView && canViewApartments;
  const canOpenRoomOverview = canManage && canViewRooms;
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
    <div className={layoutStyles.page}>
      <ModuleHeader module="rental" />
      {(canFilterByApartment || canOpenRoomOverview) && (
        <div className={layoutStyles.pageActions}>
          {canFilterByApartment && (
            <EntityPicker
              title="公寓"
              placeholder="全部公寓"
              triggerVariant="text"
              clearable
              loading={apartments.isLoading}
              error={apartments.error}
              onRetry={() => void apartments.refetch()}
              options={options}
              value={apartmentId}
              onChange={setApartmentId}
            />
          )}
          {canOpenRoomOverview && (
            <Button
              size="small"
              color="primary"
              onClick={() => void navigate('/rooms?status=VACANT')}
            >
              房间速览
            </Button>
          )}
        </div>
      )}
      {!canView ? (
        <Section>
          {canOpenRoomOverview ? (
            <p className={layoutStyles.emptyHint}>
              当前账号可新建租约，但没有查看现有租约的权限。
            </p>
          ) : (
            <p className={layoutStyles.emptyHint}>
              当前账号没有查看租约的权限。
            </p>
          )}
        </Section>
      ) : (
        <>
          {canViewBills && pendingByLease.error && (
            <Section title="待收汇总">
              <p className={layoutStyles.emptyHint}>待收数据加载失败。</p>
              <Button
                size="small"
                onClick={() => void pendingByLease.refetch()}
              >
                重试
              </Button>
            </Section>
          )}
          <div className={layoutStyles.filterPanel}>
            <SearchBar
              placeholder="搜索房间号、公寓或租客"
              value={keyword}
              onChange={setKeyword}
            />
            <Tabs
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
            <div className={layoutStyles.entityList}>
              {leases.map((lease) => (
                <EntityCard
                  key={lease.id}
                  entityType="lease"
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
                    <div className={recordStyles.recordRowDescription}>
                      待收 {formatMoney(pendingMap.get(lease.id)?.pending)}
                      {pendingMap.get(lease.id)?.hasOverdue
                        ? ` · 已逾期 ${pendingMap.get(lease.id)?.overdueDays ?? 0} 天`
                        : ''}
                    </div>
                  )}
                  <EntityMetrics
                    items={[
                      {
                        label: '每期租金',
                        value: formatMoney(lease.rentAmount),
                      },
                      { label: '起租日期', value: formatDate(lease.startDate) },
                      {
                        label: '到期日期',
                        value: lease.endDate
                          ? formatDate(lease.endDate)
                          : '不定期',
                      },
                    ]}
                  />
                  {canManageBills &&
                    [
                      'ACTIVE',
                      'RENEWING',
                      'PENDING_CHECKOUT',
                      'TERMINATED',
                    ].includes(lease.status) &&
                    (pendingMap.get(lease.id)?.collectible ?? 0) > 0 && (
                      <div className={layoutStyles.cardActions}>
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
