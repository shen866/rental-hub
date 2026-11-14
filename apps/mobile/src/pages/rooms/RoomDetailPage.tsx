import { Button } from 'antd-mobile';
import { AddOutline, RightOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  useBillsControllerList,
  useLeasesControllerList,
  useRoomsControllerGetById,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import DescriptionList from '../../components/DescriptionList';
import { usePageTitle } from '../../components/AppHeader';
import Section from '../../components/Section';
import StatusTag from '../../components/StatusTag';
import {
  billStatusLabels,
  leaseStatusLabels,
  roomStatusLabels,
} from '../../lib/labels';
import { formatDate, formatMoney, formatPercent } from '../../lib/format';
import BillDetailPopup from '../bills/BillDetailPopup';
import LeaseCreatePopup from './LeaseCreatePopup';
import RoomPreparationAction from './RoomPreparationAction';
import RoomLedgerSummary from './RoomLedgerSummary';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';

const currentLeaseStatuses = [
  'PENDING_PAYMENT',
  'ACTIVE',
  'TERMINATING',
  'EXPIRED',
];

/** 房间详情按当前账单、租约、基础资料和历史记录排序。 */
export default function RoomDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canViewRoom = hasPermission(user, 'room:view');
  const canManageRoom = hasPermission(user, 'room:manage');
  const canViewLease = hasPermission(user, 'lease:view');
  const canManageLease = hasPermission(user, 'lease:manage');
  const canViewBills = hasPermission(user, 'bill:view');
  const canViewLedger = hasPermission(user, 'ledger:view');
  const [signing, setSigning] = useState(false);
  const [billId, setBillId] = useState<string | null>(null);
  const roomQuery = useRoomsControllerGetById(id, {
    query: { enabled: canViewRoom },
  });
  const leasesQuery = useLeasesControllerList(
    { roomId: id, pageSize: 100 },
    { query: { enabled: canViewLease } },
  );
  const room = roomQuery.data?.data as
    import('@rental-hub/api-client').Room | undefined;
  const leases = leasesQuery.data?.data.items ?? [];
  const current = leases.find((lease) =>
    currentLeaseStatuses.includes(lease.status),
  );
  const history = leases.filter((lease) => lease.id !== current?.id);
  const billsQuery = useBillsControllerList(
    { leaseId: current?.id, pageSize: 100 },
    { query: { enabled: canViewBills && Boolean(current) } },
  );
  const bills = billsQuery.data?.data.items ?? [];
  usePageTitle(
    room ? `${room.apartment?.name ?? ''} ${room.roomNo}` : '房间详情',
    room?.apartmentId ? `/apartments/${room.apartmentId}` : '/apartments',
  );

  if (!canViewRoom) {
    return (
      <div className="page">
        <Section title="房间详情">
          <p className="empty-hint">当前账号没有查看房间的权限。</p>
        </Section>
      </div>
    );
  }

  return (
    <div className="page">
      <AsyncContent
        loading={roomQuery.isLoading || (canViewLease && leasesQuery.isLoading)}
        error={roomQuery.error ?? (canViewLease ? leasesQuery.error : null)}
        empty={!room}
        onRetry={() => {
          void roomQuery.refetch();
          void leasesQuery.refetch();
        }}
      >
        {room && (
          <>
            {canViewBills && current && (
              <Section
                title="当前租约账单"
                extra={<span className="metric-label">{bills.length} 期</span>}
              >
                <AsyncContent
                  loading={billsQuery.isLoading}
                  error={billsQuery.error}
                  empty={!bills.length}
                  onRetry={() => void billsQuery.refetch()}
                >
                  <div className="record-list">
                    {bills.map((bill) => (
                      <button
                        className="record-row record-row-main full-width"
                        key={bill.id}
                        onClick={() => setBillId(bill.id)}
                      >
                        <div>
                          <div className="record-row-title">
                            {bill.name ?? bill.ref}
                          </div>
                          <div className="record-row-description">
                            截止 {formatDate(bill.dueDate)} ·{' '}
                            {billStatusLabels[bill.status]}
                          </div>
                        </div>
                        <div className="record-row-amount">
                          {formatMoney(bill.totalAmount)} <RightOutline />
                        </div>
                      </button>
                    ))}
                  </div>
                </AsyncContent>
              </Section>
            )}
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
                      label: '管理费',
                      value: formatMoney(current.managementFee),
                    },
                    {
                      label: '押金',
                      value: formatMoney(
                        current.depositAmount + current.keyDepositAmount,
                      ),
                    },
                  ]}
                />
                <Button
                  block
                  fill="none"
                  color="primary"
                  onClick={() => void navigate(`/leases/${current.id}`)}
                >
                  查看合同详情 <RightOutline />
                </Button>
              </Section>
            )}
            <Section
              title="房间基本信息"
              extra={
                <StatusTag
                  status={room.status}
                  label={roomStatusLabels[room.status]}
                />
              }
            >
              <DescriptionList
                items={[
                  { label: '所属公寓', value: room.apartment?.name ?? '—' },
                  { label: '房间号', value: room.roomNo },
                  { label: '户型', value: room.layout },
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
            </Section>
            {canViewLedger && <RoomLedgerSummary roomId={room.id} />}
            {canManageRoom &&
              (room.status === 'PREPARING' ||
                room.status === 'RENOVATING' ||
                (room.status === 'VACANT' &&
                  room.apartment?.status === 'DELIVERED')) && (
                <RoomPreparationAction roomId={room.id} status={room.status} />
              )}
            {room.status === 'VACANT' &&
              room.apartment?.status === 'DELIVERED' &&
              canManageLease && (
                <Button
                  block
                  size="large"
                  color="primary"
                  onClick={() => setSigning(true)}
                >
                  <AddOutline /> 立即签约
                </Button>
              )}
            {canViewLease && history.length > 0 && (
              <Section title="历史租约记录">
                <div className="record-list">
                  {history.map((lease) => (
                    <button
                      className="record-row full-width"
                      key={lease.id}
                      onClick={() => void navigate(`/leases/${lease.id}`)}
                    >
                      <div className="record-row-main">
                        <div>
                          <div className="record-row-title">
                            {lease.tenant?.name ?? lease.ref}
                          </div>
                          <div className="record-row-description">
                            {formatDate(lease.startDate)} 至{' '}
                            {formatDate(lease.endDate)}
                          </div>
                        </div>
                        <StatusTag
                          status={lease.status}
                          label={leaseStatusLabels[lease.status]}
                        />
                      </div>
                      <div className="record-row-description">
                        租金 {formatMoney(lease.rentAmount)} · 管理费{' '}
                        {formatMoney(lease.managementFee)}
                      </div>
                    </button>
                  ))}
                </div>
              </Section>
            )}
          </>
        )}
      </AsyncContent>
      {canManageLease && (
        <LeaseCreatePopup
          room={room}
          roomId={id}
          visible={signing}
          onClose={() => setSigning(false)}
        />
      )}
      <BillDetailPopup billId={billId} onClose={() => setBillId(null)} />
    </div>
  );
}
