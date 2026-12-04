import { AddOutline, UnorderedListOutline } from 'antd-mobile-icons';
import { Button, Card, InfiniteScroll, NavBar, Tabs } from 'antd-mobile';
import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  formatRoomLayout,
  useBillsControllerLeaseGroups,
  getLeasesControllerListQueryKey,
  leasesControllerList,
  useRoomsControllerGetById,
} from '@rental-hub/api-client';
import useCardList from '../../../hooks/useCardList';
import RoomEditPopup from '../RoomEditPopup';
import RoomStateTags from '../RoomStateTags';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import DescriptionList from '../../../components/DescriptionList/DescriptionList';
import usePageBack from '../../../hooks/usePageBack';
import ReadingHistoryPopup from '../../meter-readings/history/ReadingHistoryPopup';
import { formatMoney, formatPercent } from '../../../lib/format';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import { isCheckoutSettlementDue } from '../../leases/lease';
import LeaseStatusSection from '../../leases/LeaseStatusSection';
import RoomLeaseRecords from './leases/RoomLeaseRecords';
import RoomProfitSection from './overview/RoomProfitSection';

const currentLeaseStatuses = [
  'PENDING_PAYMENT',
  'ACTIVE',
  'RENEWING',
  'PENDING_CHECKOUT',
];

/** 房间详情展示经营数据、租约、基础资料和历史记录。 */
export default function RoomDetailPage() {
  const goBack = usePageBack();
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [editing, setEditing] = useState(false);
  const [readingsVisible, setReadingsVisible] = useState(false);
  const [requestedTab, setRequestedTab] = useState(
    () => params.get('roomTab') ?? 'room',
  );
  const [initialLeaseSearch] = useState(() => {
    const search = new URLSearchParams();
    for (const key of ['availableFrom', 'availableTo']) {
      const value = params.get(key);
      if (value) search.set(key, value);
    }
    return search.toString();
  });

  const canViewRoom = hasPermission(user, 'room:view');

  const roomQuery = useRoomsControllerGetById(id, {
    query: { enabled: canViewRoom },
  });

  const canViewLease = hasPermission(user, 'lease:view');

  const leasesQuery = useCardList(
    leasesControllerList,
    getLeasesControllerListQueryKey,
    { roomId: id, pageSize: 100 },
    { query: { enabled: canViewRoom && canViewLease } },
  );

  const canViewBills = hasPermission(user, 'bill:view');
  const leases = leasesQuery.data?.data.items ?? [];
  const current = leases.find((lease) =>
    currentLeaseStatuses.includes(lease.status),
  );

  const canManageLease = hasPermission(user, 'lease:manage');
  const settlementDue =
    canManageLease &&
    isCheckoutSettlementDue(current?.checkoutPlan?.terminateDate);
  const canCollect = canViewBills && hasPermission(user, 'payment:collect');
  const receivables = useBillsControllerLeaseGroups(
    { leaseId: current?.id, pageSize: 1 },
    { query: { enabled: !!current && canCollect && !settlementDue } },
  );
  const collectible =
    receivables.data?.data.items[0]?.collectibleRemaining ?? 0;
  const canViewLedger = hasPermission(user, 'ledger:view');
  const room = roomQuery.data?.data as
    import('@rental-hub/api-client').Room | undefined;
  const editable =
    hasPermission(user, 'room:manage') &&
    (room?.apartment?.status === 'OPERATING' ||
      room?.apartment?.status === 'PREPARING');
  const history = leases.filter((lease) => lease.id !== current?.id);
  const activeTab =
    canViewLease && requestedTab === 'leases' ? 'leases' : 'room';
  const pageHeader = (
    <header className="page-header">
      <NavBar
        className="[--height:var(--page-header-nav-height)]"
        onBack={() =>
          goBack(
            room?.apartmentId
              ? `/apartments/${room.apartmentId}`
              : '/apartments',
          )
        }
      >
        <h1>
          {room ? `${room.apartment?.name ?? ''} ${room.roomNo}` : '房间详情'}
        </h1>
      </NavBar>
    </header>
  );

  if (!canViewRoom) {
    return (
      <div className="flex flex-col gap-(--section-gap)">
        {pageHeader}
        <Card
          className="card-frame border border-solid border-line rounded-ui-card shadow-ui-card"
          headerClassName="section-heading"
          title={<h2>房间详情</h2>}
        >
          <p className="text-muted text-ui-secondary leading-ui-body">
            当前账号没有查看房间的权限。
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-(--section-gap)">
      {pageHeader}
      <AsyncContent
        loading={roomQuery.isLoading}
        error={roomQuery.error}
        empty={!room}
        onRetry={() => void roomQuery.refetch()}
      >
        {room && (
          <>
            <Tabs
              className="content-tabs"
              aria-label="房间详情页签"
              activeKey={activeTab}
              onChange={setRequestedTab}
            >
              <Tabs.Tab key="room" title="房间详情" className="tab-item" />
              {canViewLease && (
                <Tabs.Tab key="leases" title="关联租约" className="tab-item" />
              )}
            </Tabs>
            {activeTab === 'room' ? (
              <>
                {room.status === 'VACANT' &&
                  !room.hasOpenBooking &&
                  room.apartment?.status === 'OPERATING' &&
                  canManageLease && (
                    <Button
                      block
                      size="middle"
                      color="primary"
                      onClick={() =>
                        void navigate({
                          pathname: `/rooms/${id}/lease/new`,
                          search: initialLeaseSearch,
                        })
                      }
                    >
                      <AddOutline aria-hidden="true" />
                      立即签约
                    </Button>
                  )}
                {canViewLease && (
                  <AsyncContent
                    loading={leasesQuery.isLoading}
                    error={
                      leasesQuery.isFetchNextPageError
                        ? null
                        : leasesQuery.error
                    }
                    onRetry={() => void leasesQuery.refetch()}
                  >
                    {current &&
                      (settlementDue && current.checkoutPlan ? (
                        <LeaseStatusSection
                          lease={current}
                          canManage={canManageLease}
                        />
                      ) : (
                        canCollect &&
                        collectible > 0 && (
                          <Button
                            size="middle"
                            block
                            color="primary"
                            onClick={() =>
                              void navigate(`/leases/${current.id}/collect`)
                            }
                          >
                            收款 {formatMoney(collectible)}
                          </Button>
                        )
                      ))}
                  </AsyncContent>
                )}
                {canViewLedger && <RoomProfitSection roomId={room.id} />}
                <Card
                  extra={<RoomStateTags room={room} />}
                  className="card-frame border border-solid border-line rounded-ui-card shadow-ui-card"
                  headerClassName="section-heading"
                  title={<h2>房间基本信息</h2>}
                >
                  <DescriptionList
                    items={[
                      { label: '所属公寓', value: room.apartment?.name ?? '—' },
                      { label: '房间号', value: room.roomNo },
                      ...(room.handoverOn
                        ? [
                            {
                              label:
                                room.status === 'PENDING_MOVE_IN'
                                  ? '预计入住日'
                                  : '换房交接日',
                              value: room.handoverOn,
                            },
                          ]
                        : []),
                      { label: '户型', value: formatRoomLayout(room) },
                      {
                        label: '面积',
                        value: room.area != null ? `${room.area}㎡` : '—',
                      },
                      { label: '楼层', value: room.floor ?? '—' },
                      {
                        label: '目标租金',
                        value: formatMoney(room.targetRent),
                      },
                      {
                        label: '家具家电',
                        value: room.furnishings?.join('、') || '—',
                      },
                      {
                        label: '分摊比例',
                        value: formatPercent(room.shareRatio),
                      },
                    ]}
                  />
                  {(editable || canViewBills) && (
                    <div className="flex flex-wrap items-center justify-end gap-2 mt-4 pt-3 [border-top:1px_solid_var(--line)]">
                      {editable && (
                        <Button
                          size="small"
                          fill="outline"
                          onClick={() => setEditing(true)}
                        >
                          编辑房间
                        </Button>
                      )}
                      {canViewBills && (
                        <Button
                          size="small"
                          fill="outline"
                          onClick={() => setReadingsVisible(true)}
                        >
                          <UnorderedListOutline aria-hidden="true" />
                          查看水电记录
                        </Button>
                      )}
                    </div>
                  )}
                </Card>
              </>
            ) : (
              <AsyncContent
                loading={leasesQuery.isLoading}
                error={
                  leasesQuery.isFetchNextPageError ? null : leasesQuery.error
                }
                empty={!leases.length}
                emptyDescription="该房间暂无关联租约"
                onRetry={() => void leasesQuery.refetch()}
              >
                <RoomLeaseRecords current={current} history={history} />
                {leasesQuery.hasNextPage && (
                  <InfiniteScroll
                    key={leasesQuery.listKey}
                    hasMore
                    loadMore={leasesQuery.loadMore}
                  />
                )}
              </AsyncContent>
            )}
          </>
        )}
      </AsyncContent>
      {editable && room && (
        <RoomEditPopup
          room={room}
          visible={editing}
          hardwareOnly={room.apartment.status === 'PREPARING'}
          onClose={() => setEditing(false)}
          onSaved={() => void roomQuery.refetch()}
        />
      )}
      {canViewBills && room && (
        <ReadingHistoryPopup
          visible={readingsVisible}
          title="水电记录"
          emptyDescription="该房间暂无水电记录"
          filters={{ roomId: room.id }}
          onClose={() => setReadingsVisible(false)}
        />
      )}
    </div>
  );
}
