import { AddOutline } from 'antd-mobile-icons';
import {
  Segmented,
  SearchBar,
  Card,
  Button,
  Tabs,
  InfiniteScroll,
} from 'antd-mobile';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  leasesControllerList,
  getLeasesControllerListQueryKey,
  useLeasesControllerList,
  useBillsControllerPendingByLease,
} from '@rental-hub/api-client';
import ApartmentPicker from '../apartments/ApartmentPicker';
import ModuleHeader from '../../layout/ModuleHeader';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import useCardList from '../../hooks/useCardList';
import useListStatusCounts from '../../hooks/useListStatusCounts';
import LeaseListCard from './LeaseListCard';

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

/** 合同列表支持按公寓和履约状态组合筛选。 */
export default function LeasesPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const [selectedApartmentId, setApartmentId] = useState(
    () => params.get('apartmentId') || undefined,
  );
  const [keyword, setKeyword] = useState(() => params.get('keyword') ?? '');
  const [segment, setSegment] = useState(
    () =>
      segments.find(({ key }) => key === params.get('status'))?.key ?? 'ALL',
  );
  const [activity, setActivity] =
    useState<(typeof activities)[number]['value']>('ALL');
  const [sortBy, setSortBy] = useState<(typeof sortOptions)[number]['value']>(
    () => (params.get('sortBy') === 'createdAt' ? 'createdAt' : 'roomNo'),
  );

  const canView = hasPermission(user, 'lease:view');
  const canManage = hasPermission(user, 'lease:manage');
  const canViewApartments = hasPermission(user, 'apartment:view');
  const apartmentId = canViewApartments ? selectedApartmentId : undefined;
  const filters = {
    activity: activity === 'ALL' ? undefined : activity,
    apartmentId,
    keyword: keyword.trim() || undefined,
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
    filters.keyword || apartmentId || segment !== 'ALL' || activity !== 'ALL',
  );
  const canCollect =
    canViewBills && hasPermission(user, 'payment:collect') && pending.isSuccess;

  function countForStatus(key: typeof segment) {
    return key === segment ? leaseList.data?.data.total : counts.get(key);
  }

  return (
    <div
      className="[&>header]:[--outer-space:max(0px,calc((100%_-_var(--content-width,var(--mobile-page-width)))_/_2))]
      [&>header]:ps-[calc(var(--outer-space)_+_var(--page-gutter)_+_env(safe-area-inset-left,0px))]
      [&>header]:pe-[calc(var(--outer-space)_+_var(--page-gutter)_+_env(safe-area-inset-right,0px))] page-sections"
    >
      <ModuleHeader
        module="rental"
        right={
          canView && (
            <dl className="m-0 flex flex-wrap justify-end gap-x-4 gap-y-1 text-ui-meta text-muted tabular-nums">
              <div className="flex items-baseline gap-1">
                <dt>租约总数</dt>
                <dd className="m-0 font-semibold text-ink">
                  {countForStatus('ALL') ?? '—'}
                </dd>
              </div>
              <div className="flex items-baseline gap-1">
                <dt>待退房数</dt>
                <dd className="m-0 font-semibold text-ink">
                  {pendingCheckouts.data?.data.total ?? '—'}
                </dd>
              </div>
            </dl>
          )
        }
      />
      <div
        className="[--outer-space:max(0px,calc((100%_-_var(--content-width,var(--mobile-page-width)))_/_2))]
        ps-[calc(var(--outer-space)_+_var(--page-gutter)_+_env(safe-area-inset-left,0px))]
        pe-[calc(var(--outer-space)_+_var(--page-gutter)_+_env(safe-area-inset-right,0px))] page-sections"
      >
        {!canView && (
          <Card className="card-frame">
            <p className="supporting-text">当前账号没有查看租约的权限。</p>
          </Card>
        )}
        {(canView || canCreateLease) && (
          <div className="flex items-center justify-between gap-3">
            {canView && (
              <SearchBar
                className="list-search [flex:1_1_140px] lg:max-w-115"
                aria-label="搜索租约"
                placeholder="搜索房号、公寓、租客或编号"
                value={keyword}
                onChange={setKeyword}
              />
            )}
            {canCreateLease && (
              <Button color="primary" onClick={() => void navigate('/rooms')}>
                <AddOutline aria-hidden="true" /> 创建租约
              </Button>
            )}
          </div>
        )}
        {canView && (
          <>
            <Tabs
              className="content-tabs"
              aria-label="租约状态"
              activeKey={segment}
              onChange={(key) =>
                setSegment(
                  segments.find((item) => item.key === key)?.key ?? 'ALL',
                )
              }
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
            <div
              className="flex items-center gap-2 flex-wrap min-w-0 [--field-height:32px]
              [--field-border:var(--line)]"
            >
              <Segmented
                aria-label="房间占用与办理计划"
                options={[...activities]}
                value={activity}
                onChange={(value) => setActivity(value as typeof activity)}
              />
              <Segmented
                aria-label="排序方式"
                options={sortOptions}
                value={sortBy}
                onChange={(value) => setSortBy(value as typeof sortBy)}
              />
              {canViewApartments && (
                <div className="ms-auto max-w-full min-w-0 w-fit">
                  <ApartmentPicker
                    title="公寓"
                    clearable
                    value={apartmentId}
                    onChange={(id) => setApartmentId(id || undefined)}
                  />
                </div>
              )}
            </div>
            <p role="status" className="-my-2 text-muted text-ui-meta">
              {leaseList.data
                ? `共 ${leaseList.data.data.total} 份租约`
                : leaseList.isLoading
                  ? '正在加载…'
                  : '数量暂不可用'}
            </p>
            {canViewBills && pending.isError && (
              <p role="alert">待收信息加载失败。</p>
            )}
          </>
        )}
        <section
          aria-label="租约列表"
          className="grid gap-2 min-w-0 lg:grid-cols-[repeat(auto-fill,minmax(min(100%,340px),1fr))]
            lg:[align-items:start] lg:gap-3 card-grid-feedback"
        >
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
                    canViewBills && pending.data
                      ? (pending.data.get(lease.id) ?? null)
                      : undefined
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
            <p className="text-muted text-ui-meta text-center">
              已显示全部租约
            </p>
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
