import { AddOutline } from 'antd-mobile-icons';
import { SearchBar, Card, Button, Tabs, InfiniteScroll } from 'antd-mobile';
import { useState } from 'react';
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
import LeaseListCard from './LeaseListCard';
import cardStyles from '../../styles/card.module.css';
import fieldStyles from '../../styles/fields.module.css';
import cardListStyles from '../../styles/card-list.module.css';
import layoutStyles from '../../styles/layout.module.css';
import tabStyles from '../../styles/page-tabs.module.css';

/** 合同列表支持按公寓和履约状态组合筛选。 */
export default function LeasesPage() {
  const { user } = useAuth();
  const desktop = useDesktopLayout();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  const [keyword, setKeyword] = useState('');
  const [apartmentId, setApartmentId] = useState<string[]>([]);

  const canView = hasPermission(user, 'lease:view');
  const canManage = hasPermission(user, 'lease:manage');
  const selected = params.get('status');
  const segment =
    selected === 'OCCUPIED' || selected === 'CHECKOUT_PLANNED'
      ? selected
      : 'ALL';
  const leaseFilters = {
    apartmentId: apartmentId[0],
    keyword: keyword.trim() || undefined,
    pageSize: 24,
  };
  const allLeases = useCardList(
    leasesControllerList,
    getLeasesControllerListQueryKey,
    leaseFilters,
    { query: { enabled: canView } },
  );
  const occupied = useCardList(
    leasesControllerList,
    getLeasesControllerListQueryKey,
    { ...leaseFilters, status: 'OCCUPIED' },
    { query: { enabled: canView } },
  );
  const planned = useCardList(
    leasesControllerList,
    getLeasesControllerListQueryKey,
    { ...leaseFilters, status: 'CHECKOUT_PLANNED' },
    { query: { enabled: canView } },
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
  const canViewApartments = hasPermission(user, 'apartment:view');

  const apartments = useApartmentsControllerListOptions(
    { pageSize: 1000 },
    { query: { enabled: canView && canViewApartments } },
  );

  const leaseList =
    segment === 'OCCUPIED'
      ? occupied
      : segment === 'CHECKOUT_PLANNED'
        ? planned
        : allLeases;
  const tabs = [
    { key: 'ALL', label: '全部', total: allLeases.data?.data.total },
    { key: 'OCCUPIED', label: '在住', total: occupied.data?.data.total },
    {
      key: 'CHECKOUT_PLANNED',
      label: '待退房',
      total: planned.data?.data.total,
    },
  ];
  const canViewRooms = hasPermission(user, 'room:view');
  const canCreateLease = canManage && canViewRooms;
  const options = (apartments.data?.data.items ?? []).map((item) => ({
    label: item.name,
    value: item.id,
  }));

  const hasFilters = Boolean(
    keyword || apartmentId.length || segment !== 'ALL',
  );
  function clearFilters() {
    setKeyword('');
    setApartmentId([]);
    handleSegmentChange('ALL');
  }
  function handleSegmentChange(next: string) {
    setParams(
      (current) => {
        const updated = new URLSearchParams(current);
        if (next === 'ALL') updated.delete('status');
        else updated.set('status', next);
        return updated;
      },
      { replace: true },
    );
  }

  return (
    <div className={layoutStyles.page}>
      <ModuleHeader module="rental" />
      {!canView && (
        <Card className={cardStyles.card}>
          <p className={layoutStyles.emptyHint}>当前账号没有查看租约的权限。</p>
        </Card>
      )}
      {canView && (
        <>
          <div className={layoutStyles.listFilters}>
            <SearchBar
              className={`${fieldStyles.fieldSearch} ${layoutStyles.listSearch}`}
              placeholder="搜索租约"
              value={keyword}
              onChange={setKeyword}
            />
            {canViewApartments && (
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
            {canManage && canViewRooms && (
              <Link to="/leases/transfer">同租客换房</Link>
            )}
          </div>
          <Tabs
            className={tabStyles.contentTabs}
            aria-label="租约状态"
            activeKey={segment}
            onChange={handleSegmentChange}
          >
            {tabs.map((tab) => (
              <Tabs.Tab
                key={tab.key}
                className={tabStyles.tabItem}
                title={
                  tab.total === undefined
                    ? tab.label
                    : `${tab.label} ${tab.total}`
                }
              />
            ))}
          </Tabs>
          {hasFilters && leaseList.data && !!leaseList.data.data.total && (
            <div className={layoutStyles.filterRow}>
              <span className={layoutStyles.emptyHint} role="status">
                找到 {leaseList.data.data.total} 份租约
              </span>
              <Button size="small" fill="none" onClick={clearFilters}>
                清除筛选
              </Button>
            </div>
          )}
          {charges.isError && <p role="alert">周期服务费用加载失败。</p>}
        </>
      )}
      <section className={`${layoutStyles.entityList} ${cardListStyles.list}`}>
        {canCreateLease && (
          <div className={cardListStyles.create}>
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
                keyword={leaseFilters.keyword}
                charges={canViewBills ? charges.data?.get(lease.id) : undefined}
                pending={canViewBills ? pending.data?.get(lease.id) : undefined}
                onCollect={
                  canViewBills &&
                  hasPermission(user, 'payment:collect') &&
                  pending.isSuccess
                    ? () => void navigate(`/leases/${lease.id}/collect`)
                    : undefined
                }
                billMessage={
                  !canViewBills
                    ? '无账单查看权限'
                    : pending.isError
                      ? '账单加载失败'
                      : pending.isPending
                        ? '账单加载中'
                        : '暂无待收'
                }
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
