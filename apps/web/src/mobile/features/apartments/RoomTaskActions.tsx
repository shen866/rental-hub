import { Button } from 'antd-mobile';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useLeasesControllerGetById,
  type Lease,
  type Room,
  type TerminateLeaseResultDto,
} from '@rental-hub/api-client';
import { PERMISSIONS, usePermission } from '../../auth/permissions';
import { SectionTitle } from '../../components/UI';
import {
  findLeaseCollectibleBill,
  outstanding,
  useRentalData,
} from '../../data/RentalDataContext';
import { money } from '../../lib/format';
import PaymentSheet from '../bills/PaymentSheet';
import TerminationForm from '../leases/TerminationForm';
import TerminationResult from '../leases/TerminationResult';
import RoomEditForm from './RoomEditForm';

/** 按房间及当前租约状态提供签约、收款、抄表、退租和档案维护。 */
export default function RoomTaskActions({
  room,
  lease,
  onChanged,
}: {
  room: Room;
  lease?: Lease;
  onChanged: () => void;
}) {
  const navigate = useNavigate();
  const can = usePermission();
  const { bills, checkouts, refresh } = useRentalData();
  const [paying, setPaying] = useState(false);
  const [editing, setEditing] = useState(false);
  const [terminating, setTerminating] = useState(false);
  const [settlement, setSettlement] = useState<TerminateLeaseResultDto | null>(
    null,
  );
  const leaseDetailQuery = useLeasesControllerGetById(lease?.id ?? '', {
    query: {
      enabled: Boolean(lease && can(PERMISSIONS.leaseManage)),
    },
  });
  const leaseDetail = leaseDetailQuery.data?.data;
  const bill = lease ? findLeaseCollectibleBill(bills, lease.id) : undefined;
  const checkout = checkouts.find((item) => item.leaseId === lease?.id);
  const canSign = room.status === 'VACANT' && !lease;
  const canMeter =
    lease &&
    ['ACTIVE', 'EXPIRED'].includes(lease.status) &&
    can(PERMISSIONS.billView);
  const canTerminate =
    leaseDetail && ['ACTIVE', 'EXPIRED'].includes(leaseDetail.status);
  const changed = () => {
    void refresh();
    onChanged();
  };
  const openMeterTasks = () => {
    if (!lease) return;
    void navigate(`/meter-readings?leaseId=${lease.id}&roomId=${room.id}`);
  };
  const primary = bill
    ? can(PERMISSIONS.billManage)
      ? {
          label: `登记收款 ${money(outstanding(bill))}`,
          onClick: () => setPaying(true),
        }
      : null
    : canSign && can(PERMISSIONS.leaseManage)
      ? {
          label: '发起签约',
          onClick: () => void navigate(`/leases/new?roomId=${room.id}`),
        }
      : lease?.status === 'TERMINATING' && checkout
        ? {
            label: '办理退租验收',
            onClick: () => void navigate(`/checkouts/${checkout.id}`),
          }
        : room.status === 'PREPARING' && can(PERMISSIONS.roomManage)
          ? { label: '完成整备', onClick: () => setEditing(true) }
          : canMeter && can(PERMISSIONS.billManage)
            ? { label: '抄水电', onClick: openMeterTasks }
            : lease?.status === 'PENDING_PAYMENT'
              ? {
                  label: '查看待首款租约',
                  onClick: () => void navigate(`/leases/${lease.id}`),
                }
              : null;

  return (
    <>
      <section className="object-actions">
        <SectionTitle title="房间操作" />
        <div className="object-action-grid">
          {lease && (
            <Button onClick={() => void navigate(`/leases/${lease.id}`)}>
              查看租约
            </Button>
          )}
          {lease && can(PERMISSIONS.billView) && (
            <Button
              onClick={() =>
                void navigate(
                  bill ? `/bills/${bill.id}` : `/bills?lease=${lease.id}`,
                )
              }
            >
              {bill ? '查看应收账单' : '查看账单'}
            </Button>
          )}
          {canMeter && <Button onClick={openMeterTasks}>抄水电</Button>}
          {lease && can(PERMISSIONS.billView) && (
            <Button
              onClick={() =>
                void navigate(
                  `/meter-readings?leaseId=${lease.id}&roomId=${room.id}&view=history`,
                )
              }
            >
              抄表记录
            </Button>
          )}
          {canTerminate && (
            <Button
              loading={leaseDetailQuery.isLoading}
              onClick={() => setTerminating(true)}
            >
              发起退租
            </Button>
          )}
          {lease?.status === 'TERMINATING' && checkout && (
            <Button onClick={() => void navigate(`/checkouts/${checkout.id}`)}>
              退租验收
            </Button>
          )}
          {can(PERMISSIONS.roomManage) && (
            <Button onClick={() => setEditing(true)}>编辑房间</Button>
          )}
        </div>
        {!lease && room.status === 'PENDING_HANDOVER' && (
          <p className="form-section-note">公寓交付后，房间才能发起签约。</p>
        )}
        {!lease && room.status === 'EXITED' && (
          <p className="form-section-note">
            房间已随拿房合同退出，仅保留档案与历史记录。
          </p>
        )}
        {lease && !can(PERMISSIONS.leaseManage) && (
          <p className="form-section-note">
            当前角色可查看租约，退租和条款变更需要租约管理权限。
          </p>
        )}
      </section>
      {settlement && <TerminationResult result={settlement} />}
      {primary && (
        <footer className="bottom-action">
          <Button block color="primary" onClick={primary.onClick}>
            {primary.label}
          </Button>
        </footer>
      )}
      <PaymentSheet
        bill={paying ? (bill ?? null) : null}
        onClose={() => setPaying(false)}
        onSaved={changed}
      />
      <RoomEditForm
        room={editing ? room : null}
        onClose={() => setEditing(false)}
        onSaved={changed}
      />
      {leaseDetail && (
        <TerminationForm
          lease={leaseDetail}
          open={terminating}
          onClose={() => setTerminating(false)}
          onSettled={(result) => {
            setSettlement(result);
            changed();
          }}
        />
      )}
    </>
  );
}
