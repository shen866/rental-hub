import usePageState from '../../hooks/usePageState';
import { AddOutline } from 'antd-mobile-icons';
import {
  ActionSheet,
  Button,
  InfiniteScroll,
  SearchBar,
  Tabs,
} from 'antd-mobile';
import { useSearchParams } from 'react-router-dom';
import { useBusinessNavigate } from '../../lib/businessRoutes';
import {
  apartmentsControllerList,
  getApartmentsControllerListQueryKey,
  useMasterLeasesControllerList,
  type ApartmentsControllerListStatus,
  type Apartment,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import PrimaryPageLayout from '../../components/PrimaryPageLayout';
import { moduleLabels } from '../../lib/navigation';
import useCardList from '../../hooks/useCardList';
import useListStatusCounts from '../../hooks/useListStatusCounts';
import { hasPermission } from '../../lib/permissions';
import ApartmentCard from './ApartmentCard';

const statusOptions = [
  { value: 'ALL', label: '全部' },
  { value: 'OPERATING', label: '经营中' },
  { value: 'PREPARING', label: '待经营' },
  { value: 'CLOSED', label: '已结束' },
] satisfies { value: ApartmentsControllerListStatus | 'ALL'; label: string }[];
const PAGE_SIZE = 20;
const MASTER_LEASES_PAGE_SIZE = 1000;

/** 按经营阶段筛选公寓，并展示各阶段的公寓数量。 */
export default function ApartmentsPage() {
  const navigate = useBusinessNavigate();
  const { user, apartment: current } = useAuth();
  const [params] = useSearchParams();

  const [keyword, setKeyword] = usePageState(
    'keyword',
    () => params.get('keyword') ?? '',
  );
  const [status, setStatus] = usePageState(
    'status',
    () =>
      statusOptions.find(({ value }) => value === params.get('status'))
        ?.value ?? 'ALL',
  );

  const canView = hasPermission(user, 'apartment:view');
  const canViewMasterLeases = hasPermission(user, 'master_lease:view');
  const search = keyword.trim() || undefined;

  const list = useCardList(
    apartmentsControllerList,
    getApartmentsControllerListQueryKey,
    {
      status: status === 'ALL' ? undefined : status,
      keyword: search,
      pageSize: PAGE_SIZE,
    },
    { query: { enabled: canView } },
  );
  const masterLeases = useMasterLeasesControllerList(
    { pageSize: MASTER_LEASES_PAGE_SIZE },
    { query: { enabled: canView && canViewMasterLeases } },
  );
  const statusCounts = useListStatusCounts(
    statusOptions.map((option) => option.value),
    (value) => ({
      keyword: search,
      status: value === 'ALL' ? undefined : value,
    }),
    apartmentsControllerList,
    getApartmentsControllerListQueryKey,
    canView,
  );

  const canManage = !current && hasPermission(user, 'apartment:manage');
  const canImport = !current && hasPermission(user, 'import:manage');
  const items = list.data?.data.items ?? [];

  const findMasterLease = (apartment: Apartment) => {
    const leases = masterLeases.data?.data.items ?? [];
    return (
      leases.find((lease) => lease.id === apartment.currentMasterLeaseId) ??
      leases.find((lease) => lease.apartmentId === apartment.id) ??
      null
    );
  };
  const changeStatus = (next: string) => {
    setStatus(
      statusOptions.find(({ value }) => value === next)?.value ?? 'ALL',
    );
  };
  /** 按经办权限展示建档与在营迁入路径。 */
  const addApartment = () => {
    ActionSheet.show({
      extra: '添加公寓',
      cancelText: '取消',
      closeOnAction: true,
      actions: [
        ...(canManage
          ? [
              {
                key: 'new',
                text: '开始承包',
                description: '先建公寓档案，再录入拿房合同',
              },
            ]
          : []),
        ...(canImport
          ? [
              {
                key: 'operating',
                text: '录入在营公寓',
                description: '接续已有合同、房态和账目',
              },
            ]
          : []),
      ],
      onAction: ({ key }) => {
        if (key === 'new') void navigate('/apartments/add/new');
        else void navigate('/apartments/add/operating');
      },
    });
  };

  return (
    <PrimaryPageLayout
      title={moduleLabels.property}
      actions={
        canView && list.data && <small>{list.data.data.total} 处公寓</small>
      }
    >
      {!canView && (
        <p className="supporting-text">当前账号没有查看公寓的权限。</p>
      )}
      {(canView || canManage || canImport) && (
        <div className="list-toolbar">
          {canView && (
            <SearchBar
              className="list-search"
              aria-label="搜索公寓名称或地址"
              value={keyword}
              placeholder="搜索公寓名称或地址"
              onChange={setKeyword}
            />
          )}
          {(canManage || canImport) && (
            <Button
              className="touch-action-button"
              size="small"
              color="primary"
              onClick={addApartment}
            >
              <AddOutline aria-hidden="true" /> 添加公寓
            </Button>
          )}
        </div>
      )}
      {canView && (
        <Tabs
          activeLineMode="fixed"
          className="content-tabs"
          aria-label="公寓状态"
          activeKey={status}
          onChange={changeStatus}
        >
          {statusOptions.map(({ value, label }) => {
            const count = statusCounts.get(value);
            return (
              <Tabs.Tab
                key={value}
                className="tab-item"
                title={count === undefined ? label : `${label} ${count}`}
              />
            );
          })}
        </Tabs>
      )}
      <section aria-label="公寓列表" className="card-grid card-grid-feedback">
        {canView && (
          <AsyncContent
            loading={list.isLoading}
            error={list.isFetchNextPageError ? null : list.error}
            empty={!items.length}
            emptyDescription={
              search
                ? '没有符合搜索条件的公寓'
                : status === 'ALL'
                  ? '尚无公寓记录'
                  : '当前状态下没有公寓'
            }
            emptyHint={
              !search && status === 'ALL' && (canManage || canImport)
                ? '使用上方「添加公寓」开始建档'
                : undefined
            }
            onClear={
              search || status !== 'ALL'
                ? () => {
                    setKeyword('');
                    setStatus('ALL');
                  }
                : undefined
            }
            onRetry={() => void list.refetch()}
          >
            {items.map((apartment) => (
              <ApartmentCard
                key={apartment.id}
                apartment={apartment}
                masterLease={
                  masterLeases.isSuccess
                    ? findMasterLease(apartment)
                    : undefined
                }
                onClick={() =>
                  void navigate(`/apartments/${apartment.id}/dashboard`)
                }
              />
            ))}
          </AsyncContent>
        )}
      </section>
      {canView && !!list.data?.data.items.length && (
        <InfiniteScroll
          key={list.listKey}
          hasMore={list.hasNextPage}
          loadMore={list.loadMore}
        />
      )}
    </PrimaryPageLayout>
  );
}
