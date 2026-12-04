import { AddOutline, LoopOutline } from 'antd-mobile-icons';
import { SearchBar, Card, Button, Tabs, InfiniteScroll } from 'antd-mobile';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  useApartmentsControllerListOptions,
  leasesControllerList,
  getLeasesControllerListQueryKey,
  useBillsControllerPendingByLease,
} from '@rental-hub/api-client';
import EntityPicker from '../../components/EntityPicker/EntityPicker';
import PickerField from '../../components/PickerField/PickerField';
import ModuleHeader from '../../layout/ModuleHeader';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import useCardList from '../../hooks/useCardList';
import useListStatusCounts from '../../hooks/useListStatusCounts';
import LeaseListCard from './LeaseListCard';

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
] satisfies { value: 'updatedAt' | 'createdAt'; label: string }[];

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
  const [period, setPeriod] = useState(
    () =>
      startPeriods.find(({ value }) => value === params.get('startPeriod'))
        ?.value ?? 'ALL',
  );
  const [sortBy, setSortBy] = useState<(typeof sortOptions)[number]['value']>(
    () => (params.get('sortBy') === 'createdAt' ? 'createdAt' : 'updatedAt'),
  );

  const canView = hasPermission(user, 'lease:view');
  const canManage = hasPermission(user, 'lease:manage');
  const canViewApartments = hasPermission(user, 'apartment:view');
  const apartmentId = canViewApartments ? selectedApartmentId : undefined;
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

  return (
    <div
      className="[&>header]:[--outer-space:max(0px,calc((100%_-_var(--content-width,var(--mobile-page-width)))_/_2))]
      [&>header]:ps-[calc(var(--outer-space)_+_var(--page-gutter)_+_env(safe-area-inset-left,0px))]
      [&>header]:pe-[calc(var(--outer-space)_+_var(--page-gutter)_+_env(safe-area-inset-right,0px))] flex
      flex-col gap-(--section-gap)"
    >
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
      <div
        className="[--outer-space:max(0px,calc((100%_-_var(--content-width,var(--mobile-page-width)))_/_2))]
        ps-[calc(var(--outer-space)_+_var(--page-gutter)_+_env(safe-area-inset-left,0px))]
        pe-[calc(var(--outer-space)_+_var(--page-gutter)_+_env(safe-area-inset-right,0px))] flex flex-col
        gap-(--section-gap)"
      >
        {!canView && (
          <Card className="card-frame border border-solid border-line rounded-ui-card shadow-ui-card">
            <p className="text-muted text-ui-secondary leading-ui-body">
              当前账号没有查看租约的权限。
            </p>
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
                const count =
                  key === segment
                    ? leaseList.data?.data.total
                    : counts.get(key);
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
              className="flex items-center gap-2 flex-wrap min-w-0 [--field-height:32px] [--field-surface:var(--surface)]
              [--field-border:var(--line)]"
            >
              <div
                role="group"
                aria-label="起租时间"
                className="scope-leases-page-periods flex items-center gap-2 flex-wrap min-w-0"
              >
                {startPeriods.map(({ value, label }) => (
                  <Button
                    key={value}
                    size="small"
                    className="[.scope-leases-page-periods_&]:text-ui-meta [.scope-leases-page-periods_&]:inline-flex
                      [.scope-leases-page-periods_&]:items-center [.scope-leases-page-periods_&]:min-h-8
                      [.scope-leases-page-periods_&]:py-1 [.scope-leases-page-periods_&]:px-2
                      [.scope-leases-page-periods_&]:border [.scope-leases-page-periods_&]:border-solid
                      [.scope-leases-page-periods_&]:border-line [.scope-leases-page-periods_&]:bg-surface
                      [.scope-leases-page-periods_&]:rounded-field [.scope-leases-page-periods_&]:text-muted
                      [.scope-leases-page-periods_&[aria-pressed=true]]:[background:var(--brand-tint)]
                      [.scope-leases-page-periods_&[aria-pressed=true]]:border-brand-ink
                      [.scope-leases-page-periods_&[aria-pressed=true]]:text-brand-ink
                      focus-visible:[outline:2px_solid_var(--field-focus)]"
                    aria-pressed={period === value}
                    onClick={() => setPeriod(value)}
                  >
                    {label}
                  </Button>
                ))}
              </div>
              {canViewApartments && (
                <div className="max-w-full min-w-0 w-fit">
                  <EntityPicker
                    title="公寓"
                    placeholder="全部公寓"
                    clearable
                    loading={apartments.isLoading}
                    error={apartments.error}
                    onRetry={() => void apartments.refetch()}
                    options={options}
                    value={apartmentId ? [apartmentId] : []}
                    onChange={([id]) => setApartmentId(id)}
                  />
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 flex-wrap min-w-0 text-muted text-ui-meta">
              <span role="status">
                {leaseList.data
                  ? `共 ${leaseList.data.data.total} 份租约`
                  : leaseList.isLoading
                    ? '正在加载…'
                    : '数量暂不可用'}
              </span>
              <div className="ms-auto">
                <PickerField
                  title="排序方式"
                  triggerVariant="inline"
                  options={sortOptions}
                  value={[sortBy]}
                  onChange={([value]) => setSortBy(value)}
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
          className="grid gap-2 min-w-0 lg:grid-cols-[repeat(auto-fill,minmax(min(100%,340px),1fr))]
            lg:[align-items:start] lg:gap-3 empty:hidden [&>[role=status]]:col-span-full
            [&>[role=alert]]:col-span-full"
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
