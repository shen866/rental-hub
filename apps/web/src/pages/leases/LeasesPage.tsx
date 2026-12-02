import { AddOutline } from 'antd-mobile-icons';
import {
  ActionSheet,
  SearchBar,
  Card,
  Button,
  Tabs,
  InfiniteScroll,
  Toast,
} from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  useApartmentsControllerListOptions,
  leasesControllerList,
  getLeasesControllerListQueryKey,
  bookingsControllerList,
  getBookingsControllerListQueryKey,
  useBookingsControllerClose,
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
import { getErrorMessage } from '../../lib/format';
import BookingCard from '../bookings/BookingCard';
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

  const queryClient = useQueryClient();
  const [keyword, setKeyword] = useState('');
  const [creating, setCreating] = useState(false);
  const [apartmentId, setApartmentId] = useState<string[]>([]);

  const canView = hasPermission(user, 'lease:view');
  const canManage = hasPermission(user, 'lease:manage');
  const canViewBookings = canView || canManage;
  const selected = params.get('status');
  const segment =
    selected === 'BOOKINGS' ||
    (canView && (selected === 'OCCUPIED' || selected === 'CHECKOUT_PLANNED'))
      ? selected
      : 'ALL';
  const includeLeases = canView && segment !== 'BOOKINGS';
  const includeBookings =
    canViewBookings &&
    !apartmentId[0] &&
    (segment === 'ALL' || segment === 'BOOKINGS');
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
  const bookings = useCardList(
    bookingsControllerList,
    getBookingsControllerListQueryKey,
    {
      status: 'OPEN',
      keyword: leaseFilters.keyword,
      pageSize: 24,
    },
    { query: { enabled: canViewBookings && !apartmentId[0] } },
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
    { query: { enabled: canViewApartments } },
  );

  const closeBooking = useBookingsControllerClose({
    mutation: {
      onSuccess: () =>
        queryClient.invalidateQueries({
          queryKey: getBookingsControllerListQueryKey(),
        }),
      onError: (error) => Toast.show(getErrorMessage(error)),
    },
  });
  const leaseList =
    segment === 'OCCUPIED'
      ? occupied
      : segment === 'CHECKOUT_PLANNED'
        ? planned
        : allLeases;
  const lists = [
    ...(includeLeases ? [leaseList] : []),
    ...(includeBookings ? [bookings] : []),
  ];
  const bookingCount = apartmentId[0] ? 0 : bookings.data?.data.total;
  const leaseCount = canView ? allLeases.data?.data.total : 0;
  const tabs = [
    {
      key: 'ALL',
      label: '全部',
      total:
        leaseCount !== undefined && bookingCount !== undefined
          ? leaseCount + bookingCount
          : undefined,
    },
    ...(canView
      ? [{ key: 'OCCUPIED', label: '在住', total: occupied.data?.data.total }]
      : []),
    { key: 'BOOKINGS', label: '待签约', total: bookingCount },
    ...(canView
      ? [
          {
            key: 'CHECKOUT_PLANNED',
            label: '待退房',
            total: planned.data?.data.total,
          },
        ]
      : []),
  ];
  const canViewRooms = hasPermission(user, 'room:view');
  const canFilterByApartment = canView && canViewApartments;
  const canCreateLease = canManage && canViewRooms;
  const options = (apartments.data?.data.items ?? []).map((item) => ({
    label: item.name,
    value: item.id,
  }));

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
      {!canViewBookings && (
        <Card className={cardStyles.card}>
          <p className={layoutStyles.emptyHint}>当前账号没有查看租约的权限。</p>
        </Card>
      )}
      {canViewBookings && (
        <>
          <div className={layoutStyles.listFilters}>
            <SearchBar
              className={`${fieldStyles.fieldSearch} ${layoutStyles.listSearch}`}
              placeholder="搜索租约或预订"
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
          {includeLeases && charges.isError && (
            <p role="alert">周期服务费用加载失败。</p>
          )}
        </>
      )}
      <section className={`${layoutStyles.entityList} ${cardListStyles.list}`}>
        {canManage && (
          <div className={cardListStyles.create}>
            <Button
              size={desktop ? 'small' : 'middle'}
              shape={desktop ? 'default' : 'rounded'}
              color="primary"
              onClick={() =>
                canCreateLease
                  ? setCreating(true)
                  : void navigate('/bookings?action=create')
              }
            >
              <AddOutline aria-hidden="true" />{' '}
              {canCreateLease ? '新增' : '新增预订'}
            </Button>
          </div>
        )}
        {canViewBookings && (
          <AsyncContent
            loading={lists.some((list) => list.isLoading)}
            error={
              lists.find((list) => list.isError && !list.isFetchNextPageError)
                ?.error
            }
            empty={!lists.some((list) => list.data?.data.items.length)}
            onRetry={() =>
              void Promise.all(lists.map((list) => list.refetch()))
            }
          >
            {includeLeases &&
              leaseList.data?.data.items.map((lease) => (
                <LeaseListCard
                  key={lease.id}
                  lease={lease}
                  charges={
                    canViewBills ? charges.data?.get(lease.id) : undefined
                  }
                  pending={
                    canViewBills ? pending.data?.get(lease.id) : undefined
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
            {includeBookings &&
              bookings.data?.data.items.map((booking) => (
                <BookingCard
                  key={booking.id}
                  booking={booking}
                  canManage={canManage && !closeBooking.isPending}
                  onClose={() => closeBooking.mutate({ id: booking.id })}
                />
              ))}
          </AsyncContent>
        )}
      </section>
      {lists.some((list) => list.hasNextPage) && (
        <InfiniteScroll
          key={lists.map((list) => list.listKey).join('|')}
          hasMore
          loadMore={async () => {
            await Promise.all(
              lists
                .filter((list) => list.hasNextPage)
                .map((list) => list.loadMore()),
            );
          }}
        />
      )}
      {creating && (
        <ActionSheet
          visible
          actions={[
            {
              key: 'lease',
              text: '创建租约',
              onClick: () => void navigate('/rooms'),
            },
            {
              key: 'booking',
              text: '新增预订',
              onClick: () => void navigate('/bookings?action=create'),
            },
          ]}
          cancelText="取消"
          onClose={() => setCreating(false)}
        />
      )}
    </div>
  );
}
