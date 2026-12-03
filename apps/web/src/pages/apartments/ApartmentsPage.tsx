import { AddOutline } from 'antd-mobile-icons';
import { Button, InfiniteScroll, SearchBar, Tabs } from 'antd-mobile';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  apartmentsControllerList,
  getApartmentsControllerListQueryKey,
  useMasterLeasesControllerList,
  type ApartmentsControllerListStatus,
  type Apartment,
} from '@rental-hub/api-client';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent';
import ModuleHeader from '../../layout/ModuleHeader';
import useCardList from '../../hooks/useCardList';
import useListStatusCounts from '../../hooks/useListStatusCounts';
import { hasPermission } from '../../lib/permissions';
import ApartmentCard from './ApartmentCard';
import ApartmentCreatePopup from './ApartmentCreatePopup';
import fieldStyles from '../../styles/fields.module.css';
import tabStyles from '../../styles/page-tabs.module.css';
import cardListStyles from '../../styles/card-list.module.css';
import layoutStyles from '../../styles/layout.module.css';

const statusOptions = [
  { value: 'ALL', label: '全部' },
  { value: 'OPERATING', label: '经营中' },
  { value: 'PREPARING', label: '筹备中' },
  { value: 'PENDING', label: '待处理' },
  { value: 'CLOSED', label: '已结束' },
] satisfies { value: ApartmentsControllerListStatus | 'ALL'; label: string }[];
const PAGE_SIZE = 20;
const MASTER_LEASES_PAGE_SIZE = 1000;

/** 按经营阶段筛选公寓，并展示各阶段的公寓数量。 */
export default function ApartmentsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const desktop = useDesktopLayout();
  const [params, setParams] = useSearchParams();

  const [creating, setCreating] = useState(false);

  const canView = hasPermission(user, 'apartment:view');
  const canViewMasterLeases = hasPermission(user, 'master_lease:view');
  const keyword = params.get('keyword') ?? '';
  const search = keyword.trim() || undefined;
  const rawStatus = params.get('status') ?? 'ALL';
  const status =
    statusOptions.find(({ value }) => value === rawStatus)?.value ?? 'ALL';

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

  const canManage = hasPermission(user, 'apartment:manage');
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
    const updated = new URLSearchParams(params);
    if (next === 'ALL') updated.delete('status');
    else updated.set('status', next);
    setParams(updated, { replace: true });
  };
  const handleApartmentCreated = () => {
    setParams({ status: 'PREPARING' }, { replace: true });
    void queryClient.invalidateQueries({
      queryKey: getApartmentsControllerListQueryKey(),
    });
  };

  return (
    <div className={layoutStyles.page}>
      <ModuleHeader
        module="property"
        right={
          canView && list.data && <small>{list.data.data.total} 处公寓</small>
        }
      />
      {!canView && (
        <p className={layoutStyles.emptyHint}>当前账号没有查看公寓的权限。</p>
      )}
      {canView && (
        <SearchBar
          className={fieldStyles.listSearch}
          aria-label="搜索公寓名称或地址"
          value={keyword}
          placeholder="搜索公寓名称或地址"
          onChange={(value) => {
            const updated = new URLSearchParams(params);
            if (value) updated.set('keyword', value);
            else updated.delete('keyword');
            setParams(updated, { replace: true });
          }}
        />
      )}
      {canView && (
        <Tabs
          className={tabStyles.contentTabs}
          aria-label="公寓状态"
          activeKey={status}
          onChange={changeStatus}
        >
          {statusOptions.map(({ value, label }) => {
            const count = statusCounts.get(value);
            return (
              <Tabs.Tab
                key={value}
                className={tabStyles.tabItem}
                title={count === undefined ? label : `${label} ${count}`}
              />
            );
          })}
        </Tabs>
      )}
      <section
        aria-label="公寓列表"
        className={`${layoutStyles.entityList} ${cardListStyles.list}`}
      >
        {canManage && (
          <div className={cardListStyles.create}>
            <Button
              size="middle"
              block={desktop}
              fill={desktop ? 'none' : 'solid'}
              shape={desktop ? 'default' : 'rounded'}
              color="primary"
              onClick={() => setCreating(true)}
            >
              <AddOutline aria-hidden="true" /> 新增公寓
            </Button>
          </div>
        )}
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
            onClearFilters={
              status === 'ALL' && !search
                ? undefined
                : () => setParams({}, { replace: true })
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
                onClick={() => void navigate(`/apartments/${apartment.id}`)}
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
      {canManage && (
        <ApartmentCreatePopup
          visible={creating}
          onClose={() => setCreating(false)}
          onSaved={handleApartmentCreated}
        />
      )}
    </div>
  );
}
