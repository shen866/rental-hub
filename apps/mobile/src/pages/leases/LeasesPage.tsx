import ActionButton from '../../components/ActionButton';
import { AddOutline } from 'antd-mobile-icons';
import EntityPicker from '../../components/EntityPicker';
import ModuleHeader from '../../components/ModuleHeader';
import { SearchBar } from '../../components/FieldControls';
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  useApartmentsControllerListOptions,
  useLeasesControllerList,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import StatusFilter from '../../components/StatusFilter';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import Section from '../../components/Section';
import layoutStyles from '../../styles/layout.module.css';
import {
  leaseSegments,
  matchesLeaseSegment,
  type LeaseSegment,
} from '../../lib/lease';
import LeaseListCard from './LeaseListCard';
import styles from './LeasesPage.module.css';

/** 合同列表支持按公寓和履约状态组合筛选。 */
export default function LeasesPage() {
  const { user } = useAuth();
  const canView = hasPermission(user, 'lease:view');
  const canManage = hasPermission(user, 'lease:manage');
  const canViewRooms = hasPermission(user, 'room:view');
  const canViewApartments = hasPermission(user, 'apartment:view');
  const canFilterByApartment = canView && canViewApartments;
  const canCreateLease = canManage && canViewRooms;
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
      <ModuleHeader
        module="rental"
        right={
          canCreateLease && (
            <ActionButton
              icon={<AddOutline />}
              size="small"
              color="primary"
              onClick={() => void navigate('/rooms')}
            >
              创建租约
            </ActionButton>
          )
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
              onChange={(next) => {
                setSegment(next);
                setParams(next === 'ALL' ? {} : { status: next }, {
                  replace: true,
                });
              }}
            />
          </div>
          <AsyncContent
            loading={query.isLoading}
            error={query.error}
            empty={!leases.length}
            onRetry={() => void query.refetch()}
          >
            <div className={styles.grid}>
              {leases.map((lease) => (
                <LeaseListCard key={lease.id} lease={lease} />
              ))}
            </div>
          </AsyncContent>
        </>
      )}
    </div>
  );
}
