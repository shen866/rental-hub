import TaskLinks from '../../components/TaskLinks';
import usePageState from '../../hooks/usePageState';
import { AddOutline } from 'antd-mobile-icons';
import { SearchBar, Card, Button, Tabs, InfiniteScroll } from 'antd-mobile';
import { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useBusinessNavigate } from '../../lib/businessRoutes';
import {
  leasesControllerList,
  getLeasesControllerListQueryKey,
  useLeasesControllerList,
  useBillsControllerPendingByLease,
} from '@rental-hub/api-client';
import Selector from '../../components/Selector';
import FilterPanel from '../../components/FilterPanel';
import Form from '../../components/Form';
import ApartmentPicker from '../apartments/ApartmentPicker';
import PrimaryPageLayout from '../../components/PrimaryPageLayout';
import { moduleLabels } from '../../lib/navigation';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import useCardList from '../../hooks/useCardList';
import useListStatusCounts from '../../hooks/useListStatusCounts';
import ApartmentStatistics from '../dashboard/ApartmentStatistics';
import LeaseListCard from './LeaseListCard';

const skeletonDelayMs = 220;

const segments = [
  { key: 'ALL', label: '全部' },
  { key: 'ACTIVE', label: '已生效' },
  { key: 'EXPIRED', label: '已到期' },
  { key: 'TERMINATED', label: '已解约' },
] as const;

const activities = [
  { value: 'ALL', label: '不限' },
  { value: 'OCCUPIED', label: '占用中' },
  { value: 'CHECKOUT_PLANNED', label: '待退房' },
  { value: 'TRANSFER_PLANNED', label: '待换房' },
] as const;

const sortOptions = [
  { value: 'roomNo', label: '按房间号顺序' },
  { value: 'createdAt', label: '按签约时间顺序' },
] satisfies { value: 'roomNo' | 'createdAt'; label: string }[];

type LeaseFilters = {
  apartmentId?: string;
  activity?: Exclude<(typeof activities)[number]['value'], 'ALL'>;
  sortBy?: 'createdAt';
};

/** 合同列表支持按公寓和履约状态组合筛选。 */
export default function LeasesPage() {
  const { propertyId } = useParams();
  const { user, apartment } = useAuth();
  const navigate = useBusinessNavigate();
  const [params] = useSearchParams();

  const [panelFilters, setPanelFilters] = usePageState<LeaseFilters>(
    'panelFilters',
    () => ({
      apartmentId: apartment
        ? undefined
        : params.get('apartmentId') || undefined,
      activity: activities.find(
        (item) => item.value === params.get('activity') && item.value !== 'ALL',
      )?.value as LeaseFilters['activity'],
      sortBy: params.get('sortBy') === 'createdAt' ? 'createdAt' : undefined,
    }),
  );
  const [keyword, setKeyword] = usePageState(
    'keyword',
    () => params.get('keyword') ?? '',
  );
  const [segment, setSegment] = usePageState(
    'segment',
    () =>
      segments.find(({ key }) => key === params.get('status'))?.key ?? 'ALL',
  );
  const listRef = useRef<HTMLElement>(null);
  const [loadingMinHeight, setLoadingMinHeight] = useState(0);
  const canView = hasPermission(user, 'lease:view');
  const canManage = hasPermission(user, 'lease:manage');
  const canViewApartments =
    !apartment && !propertyId && hasPermission(user, 'apartment:view');
  const apartmentId =
    propertyId ?? (canViewApartments ? panelFilters.apartmentId : undefined);
  const filters = {
    activity: panelFilters.activity,
    apartmentId,
    keyword: keyword.trim() || undefined,
  };
  const leaseList = useCardList(
    leasesControllerList,
    getLeasesControllerListQueryKey,
    {
      ...filters,
      status: segment === 'ALL' ? undefined : segment,
      sortBy: panelFilters.sortBy ?? 'roomNo',
      pageSize: 24,
    },
    { query: { enabled: canView } },
  );
  const [previousList, setPreviousList] = useState<{
    data: typeof leaseList.data;
    keyword: string;
    panelFilters: LeaseFilters;
  }>();
  const counts = useListStatusCounts(
    segments.map(({ key }) => key),
    (key) => ({ ...filters, status: key === 'ALL' ? undefined : key }),
    leasesControllerList,
    getLeasesControllerListQueryKey,
    canView,
  );
  const pendingCheckouts = useLeasesControllerList(
    {
      apartmentId,
      keyword: filters.keyword,
      activity: 'CHECKOUT_PLANNED',
      pageSize: 1,
    },
    { query: { enabled: canView } },
  );
  const canViewBills = canView && hasPermission(user, 'bill:view');
  const pending = useBillsControllerPendingByLease({
    query: {
      enabled: canViewBills,
      select: ({ data }) => new Map(data.map((row) => [row.leaseId, row])),
    },
  });

  const canViewRooms = hasPermission(user, 'room:view');
  const canCreateLease = canManage && canViewRooms;

  const hasFilters = Boolean(
    filters.keyword ||
    (canViewApartments && apartmentId) ||
    segment !== 'ALL' ||
    filters.activity,
  );
  const retainedData =
    leaseList.isLoading &&
    previousList?.keyword === keyword &&
    previousList.panelFilters === panelFilters
      ? previousList.data
      : undefined;
  const displayedData = leaseList.data ?? retainedData;

  useEffect(() => {
    if (!previousList) return;
    const timeout = window.setTimeout(
      () => setPreviousList(undefined),
      skeletonDelayMs,
    );
    return () => window.clearTimeout(timeout);
  }, [previousList]);

  function countForStatus(key: typeof segment) {
    return key === segment
      ? (leaseList.data?.data.total ?? counts.get(key))
      : counts.get(key);
  }

  const currentTotal = countForStatus(segment);

  /** 快速切换时短暂保留当前内容，慢请求再显示骨架屏。 */
  function changeSegment(key: string) {
    const next = segments.find((item) => item.key === key);
    if (!next || next.key === segment) return;
    const bounds = listRef.current?.getBoundingClientRect();
    // 加载期间保留当前视口中的列表空间，避免短骨架屏使文档滚动位置回退。
    setLoadingMinHeight(
      bounds
        ? Math.max(
            0,
            Math.min(bounds.height, window.innerHeight - bounds.top + 1),
          )
        : 0,
    );
    setPreviousList({ data: displayedData, keyword, panelFilters });
    setSegment(next.key);
  }

  const checkoutSelected = panelFilters.activity === 'CHECKOUT_PLANNED';
  const checkoutTotal = pendingCheckouts.data?.data.total;
  const activityLabel = activities.find(
    ({ value }) => value === panelFilters.activity,
  )?.label;

  function toggleCheckouts() {
    if (!checkoutSelected) setSegment('ALL');
    setPanelFilters({
      ...panelFilters,
      activity: checkoutSelected ? undefined : 'CHECKOUT_PLANNED',
    });
  }

  return (
    <PrimaryPageLayout
      title={moduleLabels.rental}
      actions={
        canView &&
        (apartment || propertyId) && (
          <ApartmentStatistics
            title="租约"
            onSelect={(status, activity) => {
              setKeyword('');
              setPanelFilters({ sortBy: panelFilters.sortBy, activity });
              setSegment(status ?? 'ALL');
            }}
          />
        )
      }
    >
      {!canView && (
        <Card className="card-frame">
          <p className="supporting-text">当前账号没有查看租约的权限。</p>
        </Card>
      )}
      {apartment && (canView || canManage) && (
        <TaskLinks
          label="租约相关任务"
          items={[
            { path: '/bookings', label: '预订' },
            ...(canView ? [{ path: '/checkouts', label: '退房结算' }] : []),
            ...(canViewBills
              ? [{ path: '/bills?view=COLLECTIBLE', label: '待收款' }]
              : []),
          ]}
        />
      )}
      {(canView || canCreateLease) && (
        <div className="list-toolbar">
          {canView && (
            <SearchBar
              className="list-search"
              aria-label={
                apartment
                  ? '搜索租约，支持房号、租客或编号'
                  : '搜索租约，支持房号、公寓、租客或编号'
              }
              placeholder="搜索租约"
              value={keyword}
              onChange={setKeyword}
            />
          )}
          {canView && (
            <FilterPanel<LeaseFilters>
              activeCount={
                Number(canViewApartments && !!apartmentId) +
                Number(!!filters.activity)
              }
              collapseOnDesktop
              label="租约筛选"
              filters={{ ...panelFilters, apartmentId }}
              empty={{}}
              onApply={setPanelFilters}
            >
              {(draft, setDraft) => (
                <>
                  <Form.Item label="房间占用与办理计划">
                    <Selector
                      aria-label="房间占用与办理计划"
                      className="field-selector"
                      columns={2}
                      options={[...activities]}
                      value={[draft.activity ?? 'ALL']}
                      onChange={([value]) =>
                        setDraft({
                          ...draft,
                          activity: value === 'ALL' ? undefined : value,
                        })
                      }
                    />
                  </Form.Item>
                  <Form.Item label="排序方式">
                    <Selector
                      aria-label="排序方式"
                      className="field-selector"
                      columns={2}
                      options={sortOptions}
                      value={[draft.sortBy ?? 'roomNo']}
                      onChange={([value]) =>
                        setDraft({
                          ...draft,
                          sortBy: value === 'createdAt' ? value : undefined,
                        })
                      }
                    />
                  </Form.Item>
                  {canViewApartments && (
                    <Form.Item label="公寓">
                      <ApartmentPicker
                        title="公寓"
                        clearable
                        value={draft.apartmentId}
                        onChange={(id) =>
                          setDraft({ ...draft, apartmentId: id || undefined })
                        }
                      />
                    </Form.Item>
                  )}
                </>
              )}
            </FilterPanel>
          )}
          {canCreateLease && (
            <Button
              className="touch-action-button"
              size="small"
              color="primary"
              onClick={() =>
                void navigate(
                  propertyId ? '/rooms?apartmentId=' + propertyId : '/rooms',
                )
              }
            >
              <AddOutline aria-hidden="true" /> 创建租约
            </Button>
          )}
        </div>
      )}
      {canView && (
        <>
          <Tabs
            activeLineMode="fixed"
            className="content-tabs"
            aria-label="租约状态"
            activeKey={segment}
            onChange={changeSegment}
          >
            {segments.map(({ key, label }) => {
              const count = countForStatus(key);
              return (
                <Tabs.Tab
                  key={key}
                  className="tab-item"
                  title={count === undefined ? label : `${label} ${count}`}
                />
              );
            })}
          </Tabs>
          <div className="-my-3 flex min-h-11 flex-wrap items-center justify-between gap-x-2 text-muted text-ui-meta tabular-nums">
            <div className="flex flex-wrap items-center gap-x-2">
              {activityLabel && !(apartment && checkoutSelected) && (
                <Button
                  size="small"
                  fill="none"
                  color="primary"
                  className="brand-foreground px-0"
                  aria-label={`清除${activityLabel}筛选`}
                  onClick={() =>
                    setPanelFilters({ ...panelFilters, activity: undefined })
                  }
                >
                  {activityLabel} ×
                </Button>
              )}
              <span role="status">
                {panelFilters.sortBy && '按签约时间排序 · '}
                {currentTotal !== undefined
                  ? `共 ${currentTotal} 份租约`
                  : leaseList.isLoading
                    ? '正在加载…'
                    : '数量暂不可用'}
              </span>
            </div>
            {apartment ? (
              <button
                type="button"
                className="ml-auto inline-flex min-h-11 items-center whitespace-nowrap bg-transparent border-0 p-0 text-brand-ink active:opacity-70"
                aria-pressed={checkoutSelected}
                onClick={toggleCheckouts}
              >
                <span
                  className={
                    checkoutSelected
                      ? 'rounded-field bg-surface-info px-2 py-1 font-semibold'
                      : undefined
                  }
                >
                  待退房 {checkoutTotal ?? '—'}
                  {checkoutSelected && <span aria-hidden="true"> ×</span>}
                </span>
              </button>
            ) : (
              <span className="ml-auto whitespace-nowrap">
                待退房 {checkoutTotal ?? '—'}
              </span>
            )}
          </div>
          {canViewBills && pending.isError && (
            <p role="alert">待收信息加载失败。</p>
          )}
        </>
      )}
      <section
        aria-label="租约列表"
        ref={listRef}
        inert={!!retainedData}
        aria-busy={leaseList.isLoading}
        style={
          leaseList.isLoading ? { minHeight: loadingMinHeight } : undefined
        }
        className="grid gap-2 min-w-0 lg:grid-cols-[repeat(auto-fill,minmax(min(100%,340px),1fr))]
            lg:[align-items:start] lg:gap-3 card-grid-feedback"
      >
        {canView && (
          <AsyncContent
            loading={leaseList.isLoading && !retainedData}
            error={leaseList.isFetchNextPageError ? null : leaseList.error}
            empty={!displayedData?.data.items.length}
            emptyDescription={
              hasFilters ? '没有符合筛选条件的租约' : '尚无租约记录'
            }
            emptyHint={
              !hasFilters && canCreateLease
                ? '使用上方「创建租约」选择房间并签约'
                : undefined
            }
            onClear={
              hasFilters
                ? () => {
                    setKeyword('');
                    setSegment('ALL');
                    setPanelFilters({ sortBy: panelFilters.sortBy });
                  }
                : undefined
            }
            onRetry={() => void leaseList.refetch()}
          >
            {displayedData?.data.items.map((lease) => (
              <LeaseListCard
                key={lease.id}
                lease={lease}
                keyword={filters.keyword}
                pending={
                  canViewBills && pending.data
                    ? (pending.data.get(lease.id) ?? null)
                    : undefined
                }
              />
            ))}
          </AsyncContent>
        )}
      </section>

      {canView &&
        !!leaseList.data?.data.items.length &&
        !leaseList.hasNextPage && (
          <p className="text-muted text-ui-meta text-center">已显示全部租约</p>
        )}
      {canView && leaseList.hasNextPage && (
        <InfiniteScroll
          key={leaseList.listKey}
          hasMore
          loadMore={leaseList.loadMore}
        />
      )}
    </PrimaryPageLayout>
  );
}
