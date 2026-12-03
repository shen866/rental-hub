import { useEffect, useState } from 'react';
import ResponsivePopup from '../../components/ResponsivePopup';
import { AddOutline, LoopOutline } from 'antd-mobile-icons';
import { SearchBar, Card, Button, Tabs, InfiniteScroll } from 'antd-mobile';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  useApartmentsControllerListOptions,
  leasesControllerList,
  getLeasesControllerListQueryKey,
  useBillsControllerPendingByLease,
} from '@rental-hub/api-client';
import EntityPicker from '../../components/EntityPicker';
import PickerField from '../../components/PickerField';
import ModuleHeader from '../../layout/ModuleHeader';
import AsyncContent from '../../components/AsyncContent';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import useCardList from '../../hooks/useCardList';
import useListStatusCounts from '../../hooks/useListStatusCounts';
import LeaseListCard from './LeaseListCard';
import cardStyles from '../../styles/card.module.css';
import cardListStyles from '../../styles/card-list.module.css';
import fieldStyles from '../../styles/fields.module.css';
import layoutStyles from '../../styles/layout.module.css';
import tabStyles from '../../styles/page-tabs.module.css';
import styles from './LeasesPage.module.css';

const segments = [
  { key: 'ALL', label: '全部' },
  { key: 'OCCUPIED', label: '在住' },
  { key: 'CHECKOUT_PLANNED', label: '待退房' },
  { key: 'TERMINATED', label: '已解约' },
] as const;

const startPeriods = [
  { value: 'ALL', label: '全部时间' },
  { value: 'WEEK', label: '本周起租' },
  { value: 'MONTH', label: '本月起租' },
] as const;
const sortOptions = [
  { value: 'updatedAt', label: '按更新时间排序' },
  { value: 'createdAt', label: '按创建时间排序' },
];

/** 合同列表支持按公寓和履约状态组合筛选。 */
export default function LeasesPage() {
  const { user } = useAuth();
  const desktop = useDesktopLayout();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  const [draft, setDraft] = useState<{
    period: string;
    apartmentId?: string;
  } | null>(null);
  const canView = hasPermission(user, 'lease:view');
  const canManage = hasPermission(user, 'lease:manage');
  const canViewApartments = hasPermission(user, 'apartment:view');
  const apartmentId = canViewApartments
    ? params.get('apartmentId') || undefined
    : undefined;
  const keyword = params.get('keyword') ?? '';
  const segment =
    segments.find(({ key }) => key === params.get('status'))?.key ?? 'ALL';
  const period =
    startPeriods.find(({ value }) => value === params.get('startPeriod'))
      ?.value ?? 'ALL';
  const sortBy =
    params.get('sortBy') === 'createdAt' ? 'createdAt' : 'updatedAt';
  const filters = {
    apartmentId,
    keyword: keyword.trim() || undefined,
    startPeriod: period === 'ALL' ? undefined : period,
  };
  const leaseList = useCardList(
    leasesControllerList,
    getLeasesControllerListQueryKey,
    {
      ...filters,
      status: segment === 'ALL' ? undefined : segment,
      sortBy,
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
    filters.keyword || apartmentId || segment !== 'ALL' || period !== 'ALL',
  );
  const canCollect =
    canViewBills && hasPermission(user, 'payment:collect') && pending.isSuccess;

  useEffect(() => {
    if (desktop) setDraft(null);
  }, [desktop]);

  function changeFilter(
    key: 'status' | 'keyword' | 'apartmentId' | 'startPeriod' | 'sortBy',
    value?: string,
  ) {
    const next = new URLSearchParams(window.location.search);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }

  function applyFilters() {
    if (!draft) return;
    const next = new URLSearchParams(params);
    if (draft.period === 'ALL') next.delete('startPeriod');
    else next.set('startPeriod', draft.period);
    if (draft.apartmentId) next.set('apartmentId', draft.apartmentId);
    else next.delete('apartmentId');
    setParams(next, { replace: true });
    setDraft(null);
  }
  const filterApartment = draft ? draft.apartmentId : apartmentId;
  const extraFilters = (
    <div className={styles.chips}>
      <div role="group" aria-label="起租时间" className={styles.periods}>
        {startPeriods.map(({ value, label }) => (
          <Button
            key={value}
            size="small"
            className={styles.chip}
            aria-pressed={(draft?.period ?? period) === value}
            onClick={() =>
              draft
                ? setDraft({ ...draft, period: value })
                : changeFilter(
                    'startPeriod',
                    value === 'ALL' ? undefined : value,
                  )
            }
          >
            {label}
          </Button>
        ))}
      </div>
      {canViewApartments && (
        <div className={styles.apartmentFilter}>
          <EntityPicker
            title="公寓"
            placeholder="筛选公寓"
            clearable
            loading={apartments.isLoading}
            error={apartments.error}
            onRetry={() => void apartments.refetch()}
            options={options}
            value={filterApartment ? [filterApartment] : []}
            onChange={([id]) =>
              draft
                ? setDraft({ ...draft, apartmentId: id })
                : changeFilter('apartmentId', id)
            }
          />
        </div>
      )}
    </div>
  );
  return (
    <div className={styles.page}>
      <ModuleHeader
        module="rental"
        right={
          canView &&
          canCreateLease && (
            <Button
              fill="none"
              color="primary"
              size="small"
              onClick={() => void navigate('/leases/transfer')}
            >
              <LoopOutline aria-hidden="true" /> 换房
            </Button>
          )
        }
      />
      <div className={styles.content}>
        {!canView && (
          <Card className={cardStyles.card}>
            <p className={layoutStyles.emptyHint}>
              当前账号没有查看租约的权限。
            </p>
          </Card>
        )}
        {canView && (
          <>
            <SearchBar
              className={fieldStyles.listSearch}
              aria-label="搜索租约"
              placeholder="搜索房号、公寓、租客或编号"
              value={keyword}
              onChange={(value) => changeFilter('keyword', value)}
            />
            <Tabs
              className={tabStyles.contentTabs}
              aria-label="租约状态"
              activeKey={segment}
              onChange={(key) =>
                changeFilter('status', key === 'ALL' ? undefined : key)
              }
            >
              {segments.map(({ key, label }) => {
                const count =
                  key === segment
                    ? leaseList.data?.data.total
                    : counts.get(key);
                return (
                  <Tabs.Tab
                    key={key}
                    className={tabStyles.tabItem}
                    title={count === undefined ? label : `${label} ${count}`}
                  />
                );
              })}
            </Tabs>
            {desktop ? (
              extraFilters
            ) : (
              <>
                <Button
                  size="small"
                  onClick={() => setDraft({ period, apartmentId })}
                >
                  筛选{period !== 'ALL' || apartmentId ? '（已应用）' : ''}
                </Button>
                <ResponsivePopup
                  formLayout
                  visible={!!draft}
                  label="筛选租约"
                  onClose={() => setDraft(null)}
                >
                  {draft && (
                    <>
                      {extraFilters}
                      <div className={styles.filterActions}>
                        <Button onClick={() => setDraft(null)}>取消</Button>
                        <Button color="primary" onClick={applyFilters}>
                          应用
                        </Button>
                      </div>
                    </>
                  )}
                </ResponsivePopup>
              </>
            )}
            <div className={styles.resultRow}>
              <span role="status">
                {leaseList.data
                  ? `共 ${leaseList.data.data.total} 份租约`
                  : leaseList.isLoading
                    ? '正在加载…'
                    : '数量暂不可用'}
              </span>
              <div className={styles.sort}>
                <PickerField
                  title="排序方式"
                  triggerVariant="inline"
                  options={sortOptions}
                  value={[sortBy]}
                  onChange={([value]) =>
                    changeFilter(
                      'sortBy',
                      value === 'updatedAt' ? undefined : value,
                    )
                  }
                />
              </div>
            </div>
            {canViewBills && pending.isError && (
              <p role="alert">待收信息加载失败。</p>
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
              onRetry={() => void leaseList.refetch()}
            >
              {leaseList.data?.data.items.map((lease) => (
                <LeaseListCard
                  key={lease.id}
                  lease={lease}
                  keyword={filters.keyword}
                  pending={
                    canViewBills ? pending.data?.get(lease.id) : undefined
                  }
                  canCollect={canCollect}
                />
              ))}
            </AsyncContent>
          )}
        </section>

        {canView &&
          !!leaseList.data?.data.items.length &&
          !leaseList.hasNextPage && (
            <p className={styles.end}>已显示全部租约</p>
          )}
        {canView && leaseList.hasNextPage && (
          <InfiniteScroll
            key={leaseList.listKey}
            hasMore
            loadMore={leaseList.loadMore}
          />
        )}
      </div>
    </div>
  );
}
