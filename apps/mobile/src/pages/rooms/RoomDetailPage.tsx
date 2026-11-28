import {
  AddOutline,
  FileOutline,
  RightOutline,
  UnorderedListOutline,
} from 'antd-mobile-icons';
import { List } from 'antd-mobile';
import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  formatRoomLayout,
  useBillsControllerList,
  useLeasesControllerList,
  useRoomsControllerGetById,
} from '@rental-hub/api-client';
import ActionButton from '../../components/ActionButton';
import RoomStateTags from '../../components/RoomStateTags';
import LeaseBillCard from '../leases/LeaseBillCard';
import AsyncContent from '../../components/AsyncContent';
import DescriptionList from '../../components/DescriptionList';
import PageHeader from '../../components/PageHeader';
import DetailListSection from '../../components/DetailListSection';
import ReadingHistoryPopup from '../../components/ReadingHistoryPopup';
import Section from '../../components/Section';
import StatusTag from '../../components/StatusTag';
import { leaseStatusLabels } from '../../lib/labels';
import { formatDate, formatMoney, formatPercent } from '../../lib/format';
import BillDetailPopup from '../bills/BillDetailPopup';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import RoomProfitSection from './RoomProfitSection';
import recordStyles from '../../styles/record.module.css';
import layoutStyles from '../../styles/layout.module.css';
import metricStyles from '../../styles/metric.module.css';

const currentLeaseStatuses = ['ACTIVE', 'RENEWING', 'PENDING_CHECKOUT'];

/** 房间详情汇总经营、当前账单、租约、基础资料和历史记录。 */
export default function RoomDetailPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [billId, setBillId] = useState<string | null>(null);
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

  const billsQuery = useBillsControllerList(
    { leaseId: current?.id, pageSize: 100 },
    { query: { enabled: canViewBills && Boolean(current) } },
  );

  const canManageLease = hasPermission(user, 'lease:manage');
  const canViewLedger = hasPermission(user, 'ledger:view');
  const room = roomQuery.data?.data as
    import('@rental-hub/api-client').Room | undefined;
  const history = leases.filter((lease) => lease.id !== current?.id);
  const bills = billsQuery.data?.data.items ?? [];
  const pageHeader = (
    <PageHeader
      title={room ? `${room.apartment?.name ?? ''} ${room.roomNo}` : '房间详情'}
      back={
        room?.apartmentId ? `/apartments/${room.apartmentId}` : '/apartments'
      }
    />
  );

  if (!canViewRoom) {
    return (
      <div className={layoutStyles.page}>
        {pageHeader}
        <Section title="房间详情">
          <p className={layoutStyles.emptyHint}>当前账号没有查看房间的权限。</p>
        </Section>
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
                <ActionButton
                  icon={<AddOutline />}
                  block
                  size="large"
                  color="primary"
                  onClick={() =>
                    void navigate({
                      pathname: `/rooms/${id}/lease/new`,
                      search: params.toString(),
                    })
                  }
                >
                  立即签约
                </ActionButton>
              )}
            {canViewLedger && <RoomProfitSection roomId={room.id} />}
            {canViewLease && current && (
              <Section
                title="当前租约合同"
                extra={
                  <StatusTag
                    status={current.status}
                    label={leaseStatusLabels[current.status]}
                  />
                }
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
                      label: '押金',
                      value: formatMoney(
                        current.depositAmount + current.keyDepositAmount,
                      ),
                    },
                  ]}
                />
                <ActionButton
                  icon={<FileOutline />}
                  block
                  fill="none"
                  color="primary"
                  onClick={() => void navigate(`/leases/${current.id}`)}
                >
                  查看合同详情
                </ActionButton>
              </Section>
            )}
            <Section title="房间基本信息" extra={<RoomStateTags room={room} />}>
              <DescriptionList
                items={[
                  { label: '所属公寓', value: room.apartment?.name ?? '—' },
                  { label: '房间号', value: room.roomNo },
                  { label: '户型', value: formatRoomLayout(room) },
                  { label: '面积', value: room.area ? `${room.area}㎡` : '—' },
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
              {canViewBills && (
                <div className={layoutStyles.cardActions}>
                  <ActionButton
                    icon={<UnorderedListOutline />}
                    size="small"
                    fill="outline"
                    onClick={() => setReadingsVisible(true)}
                  >
                    查看水电记录
                  </ActionButton>
                </div>
              )}
            </Section>
            {canViewBills && current && (
              <DetailListSection
                title="当前租约账单"
                extra={
                  <span className={metricStyles.metricLabel}>
                    {bills.length} 张
                  </span>
                }
              >
                <AsyncContent
                  loading={billsQuery.isLoading}
                  error={billsQuery.error}
                  empty={!bills.length}
                  onRetry={() => void billsQuery.refetch()}
                >
                  <List>
                    {bills.map((bill) => (
                      <LeaseBillCard
                        key={bill.id}
                        bill={bill}
                        onClick={() => setBillId(bill.id)}
                      />
                    ))}
                  </List>
                </AsyncContent>
              </DetailListSection>
            )}
            {canViewLease && history.length > 0 && (
              <DetailListSection title="历史租约记录">
                <div className={recordStyles.recordList}>
                  {history.map((lease) => (
                    <button
                      type="button"
                      className={recordStyles.recordRow}
                      key={lease.id}
                      onClick={() => void navigate(`/leases/${lease.id}`)}
                      aria-label={`查看合同 ${lease.ref}`}
                    >
                      <div className={recordStyles.recordRowMain}>
                        <div>
                          <div className={recordStyles.recordRowTitle}>
                            {lease.tenant?.name ?? lease.ref}
                          </div>
                          <div className={recordStyles.recordRowDescription}>
                            {formatDate(lease.startDate)} 至{' '}
                            {formatDate(lease.endDate)}
                          </div>
                        </div>
                        <div className={layoutStyles.inlineActions}>
                          <StatusTag
                            status={lease.status}
                            label={leaseStatusLabels[lease.status]}
                          />
                          <RightOutline aria-hidden="true" />
                        </div>
                      </div>
                      <p className={recordStyles.recordRowDescription}>
                        每期租金 {formatMoney(lease.rentAmount)} · 附加费{' '}
                        {formatMoney(
                          lease.fees.reduce((sum, fee) => sum + fee.amount, 0),
                        )}
                      </p>
                    </button>
                  ))}
                </div>
              </DetailListSection>
            )}
          </>
        )}
      </AsyncContent>
      <BillDetailPopup billId={billId} onClose={() => setBillId(null)} />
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
