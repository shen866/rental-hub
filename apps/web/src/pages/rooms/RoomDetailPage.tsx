import {
  AddOutline,
  FileOutline,
  RightOutline,
  UnorderedListOutline,
} from 'antd-mobile-icons';
import { Button, Card, Tag, NavBar } from 'antd-mobile';
import { useState } from 'react';
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import {
  formatRoomLayout,
  useBillsControllerLeaseGroups,
  useBillsControllerBillingPeriods,
  useLeasesControllerList,
  useRoomsControllerGetById,
} from '@rental-hub/api-client';
import { mobileStatusColor } from '../../lib/status-color';
import RoomEditPopup from '../apartments/RoomEditPopup';
import RoomStateTags from '../apartments/RoomStateTags';
import BillingPeriodCard from '../bills/BillingPeriodCard';
import AsyncContent from '../../components/AsyncContent';
import DescriptionList from '../../components/DescriptionList';
import usePageBack from '../../hooks/usePageBack';
import ReadingHistoryPopup from '../meter-readings/ReadingHistoryPopup';
import { leaseStatusLabels } from '../../lib/labels';
import { formatDate, formatMoney, formatPercent } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import { isCheckoutSettlementDue } from '../leases/lease';
import LeaseStatusSection from '../leases/LeaseStatusSection';
import RoomProfitSection from './RoomProfitSection';
import cardStyles from '../../styles/card.module.css';
import statusStyles from '../../styles/status-tag.module.css';
import headerStyles from '../../styles/page-header.module.css';
import recordStyles from '../../styles/record.module.css';
import layoutStyles from '../../styles/layout.module.css';
import metricStyles from '../../styles/metric.module.css';

const currentLeaseStatuses = [
  'PENDING_PAYMENT',
  'ACTIVE',
  'RENEWING',
  'PENDING_CHECKOUT',
];

/** 房间详情汇总经营、当前账单、租约、基础资料和历史记录。 */
export default function RoomDetailPage() {
  const goBack = usePageBack();
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [editing, setEditing] = useState(false);
  const [readingsVisible, setReadingsVisible] = useState(false);

  const canViewRoom = hasPermission(user, 'room:view');

  const roomQuery = useRoomsControllerGetById(id, {
    query: { enabled: canViewRoom },
  });

  const canViewLease = hasPermission(user, 'lease:view');

  const leasesQuery = useLeasesControllerList(
    { roomId: id, pageSize: 100 },
    { query: { enabled: canViewLease } },
  );

  const canViewBills = hasPermission(user, 'bill:view');
  const leases = leasesQuery.data?.data.items ?? [];
  const current = leases.find((lease) =>
    currentLeaseStatuses.includes(lease.status),
  );

  const billsQuery = useBillsControllerBillingPeriods(
    { leaseId: current?.id, pageSize: 100 },
    { query: { enabled: canViewBills && Boolean(current) } },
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
  const periods = billsQuery.data?.data.items ?? [];
  const pageHeader = (
    <header className={headerStyles.pageHeader}>
      <NavBar
        className={headerStyles.pageHeaderNav}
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
      <div className={layoutStyles.page}>
        {pageHeader}
        <Card
          className={cardStyles.card}
          headerClassName={cardStyles.sectionHeading}
          title={<h2>房间详情</h2>}
        >
          <p className={layoutStyles.emptyHint}>当前账号没有查看房间的权限。</p>
        </Card>
      </div>
    );
  }

  const retryRoomAndLeases = () => {
    void roomQuery.refetch();
    void leasesQuery.refetch();
  };

  return (
    <div className={layoutStyles.page}>
      {pageHeader}
      <AsyncContent
        loading={roomQuery.isLoading || (canViewLease && leasesQuery.isLoading)}
        error={roomQuery.error ?? (canViewLease ? leasesQuery.error : null)}
        empty={!room}
        onRetry={retryRoomAndLeases}
      >
        {room && (
          <>
            {room.status === 'VACANT' &&
              room.apartment?.status === 'OPERATING' &&
              canManageLease && (
                <Button
                  block
                  size="middle"
                  color="primary"
                  onClick={() =>
                    void navigate({
                      pathname: `/rooms/${id}/lease/new`,
                      search: params.toString(),
                    })
                  }
                >
                  <AddOutline aria-hidden="true" />
                  立即签约
                </Button>
              )}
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
            {canViewLedger && <RoomProfitSection roomId={room.id} />}
            {canViewLease && current && (
              <Card
                extra={
                  <Tag
                    className={statusStyles.statusTag}
                    color={mobileStatusColor(current.status)}
                    fill="outline"
                  >
                    {leaseStatusLabels[current.status] ?? current.status}
                  </Tag>
                }
                className={cardStyles.card}
                headerClassName={cardStyles.sectionHeading}
                title={<h2>当前租约合同</h2>}
              >
                <DescriptionList
                  items={[
                    { label: '租客', value: current.tenant?.name ?? '—' },
                    { label: '合同编号', value: current.ref },
                    {
                      label: '租期',
                      value: `${formatDate(current.startDate)} 至 ${formatDate(current.endDate)}`,
                    },
                    {
                      label: '每期租金',
                      value: formatMoney(current.rentAmount),
                    },
                    {
                      label: '附加费（每期）',
                      value: formatMoney(
                        current.fees.reduce((sum, fee) => sum + fee.amount, 0),
                      ),
                    },
                    {
                      label: '合同房租押金',
                      value: formatMoney(current.depositAmount),
                    },
                  ]}
                />
                <Link
                  className={layoutStyles.detailLink}
                  to={`/leases/${current.id}`}
                >
                  <FileOutline aria-hidden="true" />
                  查看合同详情
                </Link>
              </Card>
            )}
            <Card
              extra={<RoomStateTags room={room} />}
              className={cardStyles.card}
              headerClassName={cardStyles.sectionHeading}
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
                  { label: '目标租金', value: formatMoney(room.targetRent) },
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
                <div className={layoutStyles.cardActions}>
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
            {canViewBills && current && (
              <section>
                <div className={layoutStyles.detailListHeading}>
                  <h2>当前租约账单</h2>
                  <span className={metricStyles.metricLabel}>
                    {periods.length} 张
                  </span>
                </div>
                <AsyncContent
                  loading={billsQuery.isLoading}
                  error={billsQuery.error}
                  empty={!periods.length}
                  onRetry={() => void billsQuery.refetch()}
                >
                  <div className={layoutStyles.entityList}>
                    {periods.map((period) => (
                      <BillingPeriodCard
                        key={period.billingMonth}
                        period={period}
                      />
                    ))}
                  </div>
                </AsyncContent>
              </section>
            )}
            {canViewLease && history.length > 0 && (
              <section>
                <div className={layoutStyles.detailListHeading}>
                  <h2>历史租约记录</h2>
                </div>
                <div className={recordStyles.recordList}>
                  {history.map((lease) => (
                    <Link
                      className={cardStyles.cardLink}
                      key={lease.id}
                      to={`/leases/${lease.id}`}
                      aria-label={`查看合同 ${lease.ref}`}
                    >
                      <Card>
                        <div className={recordStyles.recordRowMain}>
                          <div>
                            <div className={recordStyles.recordRowTitle}>
                              {lease.tenant?.name ?? lease.ref}
                            </div>
                            <div className={recordStyles.recordRowDescription}>
                              {formatDate(lease.startDate)} 至
                              {formatDate(lease.endDate)}
                            </div>
                          </div>
                          <div className={layoutStyles.inlineActions}>
                            <Tag
                              className={statusStyles.statusTag}
                              color={mobileStatusColor(lease.status)}
                              fill="outline"
                            >
                              {leaseStatusLabels[lease.status] ?? lease.status}
                            </Tag>
                            <RightOutline aria-hidden="true" />
                          </div>
                        </div>
                        <p className={recordStyles.recordRowDescription}>
                          每期租金 {formatMoney(lease.rentAmount)} · 附加费
                          {formatMoney(
                            lease.fees.reduce(
                              (sum, fee) => sum + fee.amount,
                              0,
                            ),
                          )}
                        </p>
                      </Card>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </AsyncContent>
      {editing && editable && room && (
        <RoomEditPopup
          room={room}
          hardwareOnly={room.apartment.status === 'PREPARING'}
          onClose={() => setEditing(false)}
          onSaved={() => void roomQuery.refetch()}
        />
      )}
      {readingsVisible && room && (
        <ReadingHistoryPopup
          title="水电记录"
          emptyDescription="该房间暂无水电记录"
          filters={{ roomId: room.id }}
          onClose={() => setReadingsVisible(false)}
        />
      )}
    </div>
  );
}
