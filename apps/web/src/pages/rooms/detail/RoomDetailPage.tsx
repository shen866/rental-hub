import usePageState from '../../../hooks/usePageState';
import DetailPageLayout from '../../../components/DetailPageLayout/DetailPageLayout';
import { AddOutline, UnorderedListOutline } from 'antd-mobile-icons';
import { Button, Card, InfiniteScroll, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useParams, useSearchParams } from 'react-router-dom';
import { useBusinessNavigate } from '../../../lib/businessRoutes';
import {
  formatRoomLayout,
  useBillsControllerLeaseGroups,
  getLeasesControllerListQueryKey,
  leasesControllerList,
  useRoomsControllerGetById,
  useRoomsControllerRemove,
} from '@rental-hub/api-client';
import { confirmDeletion } from '../../../lib/confirm-deletion';
import useCardList from '../../../hooks/useCardList';
import RoomEditPopup from '../RoomEditPopup';
import RoomStateTags from '../RoomStateTags';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import DescriptionList from '../../../components/DescriptionList/DescriptionList';
import usePageBack from '../../../hooks/usePageBack';
import ReadingHistoryPopup from '../../meter-readings/history/ReadingHistoryPopup';
import {
  formatMoney,
  formatPercent,
  getErrorMessage,
} from '../../../lib/format';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import { isCheckoutSettlementDue } from '../../leases/lease';
import LeaseStatusSection from '../../leases/LeaseStatusSection';
import RoomLeaseRecords from './leases/RoomLeaseRecords';
import RoomProfitSection from './overview/RoomProfitSection';

const roomTab = { key: 'room', title: '房间详情' };
const leasesTab = { key: 'leases', title: '关联租约' };

/** 房间详情展示经营数据、租约、基础资料和历史记录。 */
export default function RoomDetailPage() {
  const goBack = usePageBack();
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useBusinessNavigate();
  const { user, apartment } = useAuth();
  const cache = useQueryClient();

  const [editing, setEditing] = useState(false);
  const [readingsVisible, setReadingsVisible] = useState(false);
  const [requestedTab, setRequestedTab] = usePageState(
    'requestedTab',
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
  const current = leases.find((lease) => lease.occupiesRoom);

  const canManageLease = hasPermission(user, 'lease:manage');
  const settlementDue =
    canManageLease &&
    isCheckoutSettlementDue(current?.checkoutPlan?.terminateDate);
  const canCollect = canViewBills && hasPermission(user, 'payment:collect');
  const receivables = useBillsControllerLeaseGroups(
    { leaseId: current?.id, pageSize: 1 },
    { query: { enabled: !!current && canCollect && !settlementDue } },
  );
  const remove = useRoomsControllerRemove({
    mutation: {
      onSuccess: async () => {
        const apartmentId =
          roomQuery.data?.status === 200
            ? roomQuery.data.data.apartmentId
            : undefined;
        Toast.show({ icon: 'success', content: '房间已删除' });
        await navigate(
          apartmentId ? `/apartments/${apartmentId}/rooms` : '/apartments',
          { replace: true },
        );
        await cache.invalidateQueries();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const canDelete = hasPermission(user, 'data:purge');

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
  const tabs = canViewLease ? [roomTab, leasesTab] : [roomTab];
  const title = room
    ? apartment
      ? '房间 ' + room.roomNo
      : `${room.apartment?.name ?? ''} ${room.roomNo}`
    : '房间详情';
  const back = () =>
    goBack(
      !apartment && room?.apartmentId
        ? `/apartments/${room.apartmentId}/rooms`
        : '/apartments',
    );

  async function handleDelete() {
    if (!room || remove.isPending) return;
    if (
      await confirmDeletion(
        `永久删除房间「${room.roomNo}」？`,
        (apartment
          ? '公寓「' + apartment.name + ' · ' + apartment.address + '」内，'
          : '') +
          '房间的预订、仪表、抄表、专属工单、租约及续租换房后续合同、账单和资金记录将一起删除，无法恢复。',
      )
    )
      remove.mutate({ id: room.id });
  }

  if (!canViewRoom) {
    return (
      <DetailPageLayout inShell title={title} back={back}>
        <Card
          className="card-frame"
          headerClassName="section-heading"
          title={<h2>房间详情</h2>}
        >
          <p className="supporting-text">当前账号没有查看房间的权限。</p>
        </Card>
      </DetailPageLayout>
    );
  }

  return (
    <DetailPageLayout
      inShell
      title={title}
      back={back}
      tabs={
        room && !roomQuery.isLoading && !roomQuery.isError
          ? {
              label: '房间详情页签',
              items: tabs,
              activeKey: activeTab,
              onChange: setRequestedTab,
            }
          : undefined
      }
    >
      <AsyncContent
        loading={roomQuery.isLoading}
        error={roomQuery.error}
        empty={!room}
        onRetry={() => void roomQuery.refetch()}
      >
        {room && (
          <>
            {activeTab === 'room' ? (
              <>
                {apartment && current && canViewLease && (
                  <Button
                    block
                    size="middle"
                    onClick={() => void navigate('/leases/' + current.id)}
                  >
                    查看在住租约 · {current.tenant?.name ?? room.roomNo}
                  </Button>
                )}
                {room.status === 'VACANT' &&
                  room.maintenanceStatus !== 'MAINTENANCE' &&
                  !room.hasOpenBooking &&
                  room.apartment?.canRent &&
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
                  extra={<RoomStateTags compact room={room} />}
                  className="card-frame"
                  headerClassName="section-heading"
                  title={<h2>房间基本信息</h2>}
                >
                  <DescriptionList
                    items={[
                      ...(!apartment
                        ? [
                            {
                              label: '所属公寓',
                              value: room.apartment?.name ?? '—',
                            },
                            { label: '房间号', value: room.roomNo },
                          ]
                        : []),
                      {
                        label: '目标月租金',
                        value:
                          room.targetRent == null
                            ? '未设置'
                            : formatMoney(room.targetRent),
                      },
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
                      ...(room.area != null
                        ? [{ label: '面积', value: `${room.area}㎡` }]
                        : []),
                      ...(room.floor != null
                        ? [{ label: '楼层', value: room.floor }]
                        : []),
                      ...(room.furnishings?.length
                        ? [
                            {
                              label: '家具家电',
                              value: room.furnishings.join('、'),
                            },
                          ]
                        : []),
                      {
                        label: '分摊比例',
                        value: formatPercent(room.shareRatio),
                      },
                    ]}
                  />
                  {(editable || canViewBills) && (
                    <div className="card-actions">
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
                {canDelete && (
                  <Button
                    size="middle"
                    fill="none"
                    color="danger"
                    className="self-end touch-action-button"
                    loading={remove.isPending}
                    disabled={remove.isPending}
                    onClick={() => void handleDelete()}
                  >
                    删除房间
                  </Button>
                )}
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
          scope={{ roomId: room.id }}
          room={{ apartmentName: room.apartment?.name, roomNo: room.roomNo }}
          onClose={() => setReadingsVisible(false)}
        />
      )}
    </DetailPageLayout>
  );
}
