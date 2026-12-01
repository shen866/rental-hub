import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  useApartmentsControllerListOptions,
  useLeasesControllerList,
  useBillsControllerPendingByLease,
} from '@rental-hub/api-client';
import FloatingCreateButton from '../../components/FloatingCreateButton';
import EntityPicker from '../../components/EntityPicker';
import ModuleHeader from '../../components/ModuleHeader';
import { SearchBar } from '../../components/FieldControls';
import AsyncContent from '../../components/AsyncContent';
import StatusFilter from '../../components/StatusFilter';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import Section from '../../components/Section';
import { leaseSegments, matchesLeaseSegment, type LeaseSegment } from './lease';
import LeaseListCard from './LeaseListCard';
import layoutStyles from '../../styles/layout.module.css';
import styles from './LeasesPage.module.css';

/** 合同列表支持按公寓和履约状态组合筛选。 */
export default function LeasesPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  const [keyword, setKeyword] = useState('');
  const [apartmentId, setApartmentId] = useState<string[]>([]);

  const initial = params.get('status') ?? 'ALL';

  const [segment, setSegment] = useState<LeaseSegment>(
    leaseSegments.some((tab) => tab.key === initial)
      ? (initial as LeaseSegment)
      : 'ALL',
  );

  const canView = hasPermission(user, 'lease:view');

  const query = useLeasesControllerList(
    { pageSize: 1000 },
    { query: { enabled: canView } },
  );

  const pending = useBillsControllerPendingByLease({
    query: {
      enabled: canView && hasPermission(user, 'bill:view'),
      select: ({ data }) => new Map(data.map((row) => [row.leaseId, row])),
    },
  });
  const canViewApartments = hasPermission(user, 'apartment:view');

  const apartments = useApartmentsControllerListOptions(
    { pageSize: 1000 },
    { query: { enabled: canViewApartments } },
  );

  const canManage = hasPermission(user, 'lease:manage');
  const canViewRooms = hasPermission(user, 'room:view');
  const canFilterByApartment = canView && canViewApartments;
  const canCreateLease = canManage && canViewRooms;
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

  const handleSegmentChange = (next: LeaseSegment) => {
    setSegment(next);
    setParams(next === 'ALL' ? {} : { status: next }, {
      replace: true,
    });
  };

  return (
    <div className={layoutStyles.page}>
      <ModuleHeader
        module="rental"
        right={
          canView && query.data && <small>{query.data.data.total} 份租约</small>
        }
      />
      {!canView ? (
        <Section>
          {canCreateLease ? (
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
          <div className={layoutStyles.listFilters}>
            <SearchBar
              className={layoutStyles.listSearch}
              placeholder="搜索房间号、公寓或租客"
              value={keyword}
              onChange={setKeyword}
            />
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
            <StatusFilter
              options={leaseSegments.map((tab) => ({
                value: tab.key,
                label: `${tab.label} ${segmentCounts.get(tab.key) ?? 0}`,
              }))}
              value={segment}
              onChange={handleSegmentChange}
            />
          </div>
          {pending.isError && <p role="alert">待收金额加载失败。</p>}
          <AsyncContent
            loading={query.isLoading}
            error={query.error}
            empty={!leases.length}
            onRetry={() => void query.refetch()}
          >
            <div className={styles.grid}>
              {leases.map((lease) => (
                <LeaseListCard
                  key={lease.id}
                  lease={lease}
                  pending={pending.data?.get(lease.id)}
                />
              ))}
            </div>
          </AsyncContent>
        </>
      )}
      {canCreateLease && (
        <FloatingCreateButton onClick={() => void navigate('/rooms')}>
          创建租约
        </FloatingCreateButton>
      )}
    </div>
  );
}
