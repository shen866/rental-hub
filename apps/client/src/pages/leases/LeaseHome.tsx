import { leasesControllerRemove } from '@rental-hub/api-client';
import { DeleteRecord } from '../../components/business';
import {
  type LeaseDetailResponseDto,
  type RoomDepositSummaryDto,
} from '@rental-hub/api-client';
import { useNavigate } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import {
  SummaryActions,
  DetailSummary,
  LeaseAmounts,
} from '../../components/business';
import { ActionGrid, Flex, Tag, type Action } from '../../components/ui';
import { money } from '../../lib/money';

/** 仅展示本公寓可用的办理入口。预约换房和预约退房相互排斥。 */
export default function LeaseHome({
  removed,
  lease,
  apartmentId,
  title,
  today,
  summary,
  moveIn,
  openRelated,
  canVoidCheckout,
  settlementNet,
  renew,
  transfer,
  go,
}: {
  removed: () => void;
  lease: LeaseDetailResponseDto;
  apartmentId: string;
  title: string;
  today: string;
  summary?: RoomDepositSummaryDto;
  moveIn: boolean;
  openRelated: (id: string) => void;
  canVoidCheckout: boolean;
  settlementNet?: number;
  renew: boolean;
  transfer: boolean;
  go: (panel: string) => void;
}) {
  const navigate = useNavigate();
  const { can } = useScope();
  const allow = (key: string) => can(apartmentId, key);
  const manage = lease.canSettle && allow('lease:manage');
  const deposit = allow('deposit:view');
  const end = lease.endDate?.slice(0, 10);
  const days = end
    ? Math.ceil((Date.parse(end) - Date.parse(today)) / 86400000)
    : Infinity;
  const checkout = lease.checkoutPlan?.terminateDate;
  const move = lease.plannedTransferDate?.slice(0, 10);

  const pending = lease.startDate.slice(0, 10) > today;
  const contract =
    lease.status === 'TERMINATED'
      ? '终止'
      : lease.hasExpired || lease.status === 'EXPIRED'
        ? '到期'
        : '生效';
  const stage = !lease.occupiesRoom
    ? '履约已结束'
    : pending
      ? '待入住'
      : '在租中';
  const reminders: string[] = [];
  if (lease.occupiesRoom) {
    if (checkout)
      reminders.push('已预约 ' + checkout + ' 退房，办结前仍占用本房。');
    if (move) reminders.push('已预约 ' + move + ' 换房，交接前仍占用原房。');
    if (pending)
      reminders.push(
        '起租日 ' + lease.startDate.slice(0, 10) + ' 起可办理交接结算。',
      );
    else if (contract === '到期')
      reminders.push('合同已到期，房间仍由当前租客占用。');
    else if (!checkout && !move && days <= 7)
      reminders.push(
        days === 0 ? '合同今天到期。' : '合同还有 ' + days + ' 天到期。',
      );
  } else if (settlementNet != null) {
    reminders.push(
      '退房已办结，原占用已释放。' +
        (settlementNet === 0
          ? '零额结清'
          : (settlementNet > 0 ? '已补收 ' : '已退款 ') +
            money(Math.abs(settlementNet))),
    );
  }
  const items: Action[] = [];
  const related: Action[] = [];
  function add(label: string, icon: Action['icon'], primary = false) {
    items.push({ id: label, icon, label, primary, onClick: () => go(label) });
  }
  if (summary?.totalDueAmount && allow('payment:collect'))
    add('登记收款', 'Charge');
  if (lease.canSettle && allow('bill:manage')) add('临时收费', 'Extra');
  if (deposit) add('押金详情', 'Bankcard');
  if (manage && !move && !pending) add('退房结算', 'Receipt', true);
  if (moveIn) add('办理入住', 'Key');
  if (renew) add('办理续租', 'Loop');
  if (transfer) add(move ? '换房交接' : '办理换房', 'Swap');
  if (manage && !move) add(checkout ? '取消预约' : '预约退房', 'PlanExit');
  if (settlementNet != null) add('结算详情', 'Receipt');
  if (canVoidCheckout) add('作废结算', 'Cancel');
  if (allow('bill:view'))
    related.push({
      id: 'bills',
      label: '账单明细',
      icon: 'Bill',
      onClick: () =>
        void navigate('/bills?view=ALL', {
          state: {
            apartmentId,
            leaseId: lease.id,
            roomNo: lease.room.roomNo,
            tenantName: lease.tenant.name,
          },
        }),
    });
  related.push({
    id: 'history',
    label: '办理记录',
    icon: 'History',
    onClick: () => go('办理记录'),
  });
  if (allow('room:view'))
    related.push({
      id: 'room',
      label: '房间信息',
      icon: 'Door',
      onClick: () =>
        void navigate(
          '/rooms?' +
            new URLSearchParams({
              apt: apartmentId,
              room: lease.roomId,
            }).toString(),
        ),
    });
  if (lease.transferFromLeaseId)
    related.push({
      id: 'from',
      icon: 'Door',
      label: '原房租约',
      onClick: () => openRelated(lease.transferFromLeaseId),
    });
  if (lease.transferSuccessorId)
    related.push({
      id: 'to',
      icon: 'NewDoor',
      label: '换入租约',
      onClick: () => openRelated(lease.transferSuccessorId),
    });

  const format = (amount?: number) =>
    amount == null ? undefined : money(amount).replace(/\.00$/, '');
  const monthlyRent =
    summary?.monthlyRent ??
    lease.rentAmount /
      { MONTHLY: 1, QUARTERLY: 3, YEARLY: 12 }[lease.rentCycle];
  return (
    <div>
      <DetailSummary
        actions={<SummaryActions name="租约" view={() => go('合同信息')} />}
        kind="lease"
        title={lease.tenant.name}
        description={title}
        icon="File"
      >
        <Flex gap="sm" wrap className="tw:mt-md">
          <Tag
            tone={
              contract === '生效'
                ? 'success'
                : contract === '到期'
                  ? 'warning'
                  : 'neutral'
            }
          >
            {contract}
          </Tag>
          <Tag tone={lease.occupiesRoom ? 'info' : 'neutral'}>{stage}</Tag>
          {checkout && <Tag tone="error">待退房</Tag>}
          {move && <Tag tone="purple">待换房</Tag>}
        </Flex>
        <Flex align="center" justify="space-between" data-summary-row="">
          <span>租期</span>
          <b>
            {lease.startDate.slice(0, 10)} 至 {end ?? '无固定期限'}
          </b>
        </Flex>
        <LeaseAmounts
          monthlyRent={format(monthlyRent)}
          deposit={deposit ? format(summary?.balance) : undefined}
          outstanding={format(summary?.totalDueAmount)}
        />
      </DetailSummary>
      {reminders.length > 0 && (
        <p className="tw:mt-md tw:text-caption tw:text-secondary">
          {reminders.join('')}
        </p>
      )}
      {items.length > 0 && (
        <>
          <h3 className="tw:mt-md">业务办理</h3>
          <ActionGrid items={items} />
        </>
      )}
      <h3 className="tw:mt-md">相关信息</h3>
      <ActionGrid items={related} />
      {!lease.transferFromLeaseId && !lease.transferSuccessorId && (
        <DeleteRecord
          apartmentId={apartmentId}
          title="删除租约"
          subject={
            lease.room.roomNo +
            ' · ' +
            lease.tenant.name +
            ' · ' +
            lease.startDate.slice(0, 10) +
            ' 起'
          }
          target={lease.id}
          impact="将清除本租约、后续续租及换房合同、关联预订、抄表、账单、收付款、押金和结算记录，释放相关占用。"
          remove={(r) => leasesControllerRemove(lease.id, r)}
          done={removed}
        />
      )}
    </div>
  );
}
