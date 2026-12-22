import {
  type LeaseDetailResponseDto,
  type RoomDepositSummaryDto,
} from '@rental-hub/api-client';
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
  lease,
  apartmentId,
  title,
  today,
  summary,
  moveIn,
  openRelated,
  canVoidCheckout,
  renew,
  transfer,
  go,
}: {
  lease: LeaseDetailResponseDto;
  apartmentId: string;
  title: string;
  today: string;
  summary?: RoomDepositSummaryDto;
  moveIn: boolean;
  openRelated: (id: string) => void;
  canVoidCheckout: boolean;
  renew: boolean;
  transfer: boolean;
  go: (panel: string) => void;
}) {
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
  const state = !lease.occupiesRoom
    ? '已结束'
    : move
      ? '待换房'
      : checkout
        ? '待退房'
        : lease.startDate.slice(0, 10) > today
          ? '待入住'
          : days < 0
            ? '已到期'
            : days <= 7
              ? '即将到期'
              : '履约中';
  const items: Action[] = [];
  function add(label: string, icon: Action['icon']) {
    items.push({
      id: icon + ':' + label,
      label,
      icon,
      onClick: () => go(label),
    });
  }
  if (moveIn) add('办理入住', 'Key');
  if (summary?.totalDueAmount && allow('payment:collect'))
    add('登记收款', 'Charge');
  else if (summary && lease.canSettle && allow('bill:manage'))
    add('临时收费', 'Extra');

  if (renew) add('办理续租', 'Loop');
  if (transfer) add(move ? '预约换房' : '办理换房', 'Swap');
  if (manage && !move) {
    add(checkout ? '取消预约' : '预约退房', 'PlanExit');
    add('退房结算', 'Receipt');
  }

  if (deposit) add('押金详情', 'Bankcard');
  add('办理记录', 'History');
  if (manage && !move) add('终止租约', 'End');
  if (lease.transferFromLeaseId)
    items.push({
      id: 'from',
      icon: 'Door',
      label: '原房租约',
      onClick: () => openRelated(lease.transferFromLeaseId),
    });
  if (lease.transferSuccessorId)
    items.push({
      id: 'to',
      icon: 'NewDoor',
      label: '换入租约',
      onClick: () => openRelated(lease.transferSuccessorId),
    });
  if (canVoidCheckout) add('作废结算', 'Receipt');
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
        tag={
          <Tag
            tone={
              checkout
                ? 'error'
                : move
                  ? 'purple'
                  : state === '待入住'
                    ? 'info'
                    : state === '履约中'
                      ? 'success'
                      : state === '已结束'
                        ? 'neutral'
                        : 'warning'
            }
          >
            {state}
          </Tag>
        }
      >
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
        />{' '}
      </DetailSummary>
      <ActionGrid items={items} />
    </div>
  );
}
