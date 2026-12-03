import { AddOutline, LoopOutline } from 'antd-mobile-icons';
import { SearchBar, Card, Button, Tabs, InfiniteScroll } from 'antd-mobile';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  useApartmentsControllerListOptions,
  leasesControllerList,
  getLeasesControllerListQueryKey,
  useBillsControllerPendingByLease,
  useBillsControllerCurrentLeaseCharges,
  type RecurringLeaseChargeDto,
} from '@rental-hub/api-client';
import EntityPicker from '../../components/EntityPicker';
import ModuleHeader from '../../layout/ModuleHeader';
import AsyncContent from '../../components/AsyncContent';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import useCardList from '../../hooks/useCardList';
import useListStatusCounts from '../../hooks/useListStatusCounts';
import LeaseListCard from './LeaseListCard';
import cardStyles from '../../styles/card.module.css';
import fieldStyles from '../../styles/fields.module.css';
import cardListStyles from '../../styles/card-list.module.css';
import layoutStyles from '../../styles/layout.module.css';
import styles from './LeasesPage.module.css';

const segments = [
  { key: 'ALL', label: '全部租约' },
  { key: 'OCCUPIED', label: '在住' },
  { key: 'CHECKOUT_PLANNED', label: '待退房' },
] as const;

/** 合同列表支持按公寓和履约状态组合筛选。 */
export default function LeasesPage() {
  const { user } = useAuth();
  const desktop = useDesktopLayout();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  const canView = hasPermission(user, 'lease:view');
  const canManage = hasPermission(user, 'lease:manage');
  const canViewApartments = hasPermission(user, 'apartment:view');
  const apartmentId = canViewApartments
    ? params.get('apartmentId') || undefined
    : undefined;
  const keyword = params.get('keyword') ?? '';
  const segment =
    segments.find(({ key }) => key === params.get('status'))?.key ?? 'ALL';
  const filters = { apartmentId, keyword: keyword.trim() || undefined };
  const leaseList = useCardList(
    leasesControllerList,
    getLeasesControllerListQueryKey,
    {
      ...filters,
      status: segment === 'ALL' ? undefined : segment,
      pageSize: 24,
    },
    { query: { enabled: canView } },
  );
  const counts = useListStatusCounts(
    segments.map(({ key }) => key).filter((key) => key !== segment),
    (key) => ({ ...filters, status: key === 'ALL' ? undefined : key }),
    leasesControllerList,
    getLeasesControllerListQueryKey,
    canView,
  );
  const canViewBills = canView && hasPermission(user, 'bill:view');
  const charges = useBillsControllerCurrentLeaseCharges({
    query: {
      enabled: canViewBills,
      select: ({ data }) => {
        const grouped = new Map<string, RecurringLeaseChargeDto[]>();
        for (const charge of data) {
          const items = grouped.get(charge.leaseId);
          if (items) items.push(charge);
          else grouped.set(charge.leaseId, [charge]);
        }
        return grouped;
      },
    },
  });
  const pending = useBillsControllerPendingByLease({
    query: {
      enabled: canViewBills,
      select: ({ data }) => new Map(data.map((row) => [row.leaseId, row])),
    },
  });
  const apartments = useApartmentsControllerListOptions(
    { pageSize: 1000 },
    { query: { enabled: canView && canViewApartments } },
  );

  const canViewRooms = hasPermission(user, 'room:view');
  const canCreateLease = canManage && canViewRooms;
  const options = (apartments.data?.data.items ?? []).map((item) => ({
    label: item.name,
    value: item.id,
  }));

  const hasFilters = Boolean(
    filters.keyword || apartmentId || segment !== 'ALL',
  );
  const canCollect =
    canViewBills && hasPermission(user, 'payment:collect') && pending.isSuccess;
  const balanceMessage = pending.isError
    ? '加载失败'
    : pending.isPending
      ? '加载中…'
      : undefined;

  function changeFilter(
    key: 'status' | 'keyword' | 'apartmentId',
    value?: string,
  ) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }
  function clearFilters() {
    const next = new URLSearchParams(params);
    for (const key of ['status', 'keyword', 'apartmentId']) next.delete(key);
    setParams(next, { replace: true });
  }

  return (
    <div className={layoutStyles.page}>
      <ModuleHeader
        module="rental"
        right={
          canView &&
          canCreateLease && (
            <Link className={styles.transfer} to="/leases/transfer">
              <LoopOutline aria-hidden="true" />
              同租客换房
            </Link>
          )
        }
      />
      {!canView && (
        <Card className={cardStyles.card}>
          <p className={layoutStyles.emptyHint}>当前账号没有查看租约的权限。</p>
        </Card>
      )}
      {canView && (
        <>
          <div className={styles.controls}>
            <Tabs
              activeLineMode="fixed"
              className={styles.segments}
              aria-label="租约状态"
              activeKey={segment}
              onChange={(key) =>
                changeFilter('status', key === 'ALL' ? undefined : key)
              }
            >
              {segments.map(({ key, label }) => (
                <Tabs.Tab
                  className={styles.segmentTab}
                  key={key}
                  title={
                    <span className={styles.segment}>
                      <span>{label}</span>
                      <strong>
                        {(key === segment
                          ? leaseList.data?.data.total
                          : counts.get(key)) ?? '—'}
                      </strong>
                    </span>
                  }
                />
              ))}
            </Tabs>
            <div className={styles.toolbar}>
              <SearchBar
                className={fieldStyles.fieldSearch}
                aria-label="搜索租约"
                placeholder="搜索房号、公寓或租客"
                value={keyword}
                onChange={(value) => changeFilter('keyword', value)}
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
                  value={apartmentId ? [apartmentId] : []}
                  onChange={([id]) => changeFilter('apartmentId', id)}
                />
              )}
            </div>
          </div>
          {hasFilters && !!leaseList.data?.data.total && (
            <div className={layoutStyles.filterRow}>
              <span role="status" className={layoutStyles.emptyHint}>
                找到 {leaseList.data.data.total} 份租约
              </span>
              <Button size="small" fill="none" onClick={clearFilters}>
                清除筛选
              </Button>
            </div>
          )}
          {canViewBills && charges.isError && (
            <p role="alert">周期服务费用加载失败。</p>
          )}
        </>
      )}
      <section
        aria-label="租约列表"
        className={`${styles.register} ${cardListStyles.list}`}
      >
        {canCreateLease && (
          <div className={`${cardListStyles.create} ${styles.create}`}>
            <Button
              size="middle"
              block={desktop}
              fill={desktop ? 'none' : 'solid'}
              shape={desktop ? 'default' : 'rounded'}
              color="primary"
              onClick={() => void navigate('/rooms')}
            >
              <AddOutline aria-hidden="true" /> 创建租约
            </Button>
          </div>
        )}
        {canView && (
          <AsyncContent
            loading={leaseList.isLoading}
            error={leaseList.isFetchNextPageError ? null : leaseList.error}
            empty={!leaseList.data?.data.items.length}
            emptyDescription={
              hasFilters ? '没有符合筛选条件的租约' : '尚无租约记录'
            }
            onClearFilters={hasFilters ? clearFilters : undefined}
            onRetry={() => void leaseList.refetch()}
          >
            {leaseList.data?.data.items.map((lease) => (
              <LeaseListCard
                key={lease.id}
                lease={lease}
                keyword={filters.keyword}
                charges={canViewBills ? charges.data?.get(lease.id) : undefined}
                pending={canViewBills ? pending.data?.get(lease.id) : undefined}
                showBalance={canViewBills}
                balanceMessage={balanceMessage}
                canCollect={canCollect}
              />
            ))}
          </AsyncContent>
        )}
      </section>

      {canView && leaseList.hasNextPage && (
        <InfiniteScroll
          key={leaseList.listKey}
          hasMore
          loadMore={leaseList.loadMore}
        />
      )}
    </div>
  );
}
