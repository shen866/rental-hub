import { useState } from 'react';
import { BillDetail } from '../bills/BillDetail';
import { Drawer } from '@rental-hub/ui';
import { canStartCheckout } from './directoryRules';
import { type LeasePanel, panelTitles } from './leasePanels';
import { useRead } from '../../auth/useRead';
import {
  billsControllerList,
  leasesControllerRemove,
} from '@rental-hub/api-client';
import { DeleteRecord } from '../../components/business';
import {
  type LeaseDetailResponseDto,
  type RoomDepositSummaryDto,
} from '@rental-hub/api-client';
import { useNavigate } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import { DetailSummary, LeaseAmounts } from '../../components/business';
import {
  Button,
  ActionGrid,
  primaryAction,
  Disclosure,
  Flex,
  Tag,
  type Action,
} from '@rental-hub/ui';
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
  go: (panel: LeasePanel) => void;
}) {
  const navigate = useNavigate();
  const { can } = useScope();
  const allow = (key: string) => can(apartmentId, key);
  const check = allow('bill:view');
  const archived = !!lease.managementHandoverId;
  const [fee, inspect] = useState('');
  const pendingUtilities = useRead(
    apartmentId,
    ['pending-utilities', lease.id],
    (r) =>
      billsControllerList(
        { leaseId: lease.id, status: 'PENDING', page: 1, pageSize: 100 },
        r,
      ),
    check && !archived && !lease.isVoided,
  );
  const meters = pendingUtilities.data?.items.filter(
    (row) => row.category === 'UTILITY',
  );
  const unverified = useRead(
    apartmentId,
    ['unverified', lease.id],
    (r) =>
      billsControllerList(
        { leaseId: lease.id, status: 'UNVERIFIED', page: 1, pageSize: 100 },
        r,
      ),
    check && !archived,
  );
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
      ? 'terminated'
      : lease.hasExpired || lease.status === 'EXPIRED'
        ? 'expired'
        : 'active';
  const stage = !lease.occupiesRoom ? '已结束' : pending ? '待入住' : '在租中';
  const reminders: string[] = [];
  if (lease.occupiesRoom) {
    if (checkout)
      reminders.push('已预约 ' + checkout + ' 退房，办结前仍占用本房。');
    if (move) reminders.push('已预约 ' + move + ' 换房，交接前仍占用原房。');
    if (pending)
      reminders.push(
        '起租日 ' + lease.startDate.slice(0, 10) + ' 起可办理交接结算。',
      );
    else if (contract === 'expired')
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
  function add(panel: LeasePanel, icon: Action['icon']) {
    items.push({
      id: panel,
      icon,
      label: panelTitles[panel],
      primary:
        panel === 'checkout' || panel === 'moveIn' || panel === 'handover',
      danger: panel === 'cancelPlan' || panel === 'voidSettlement',
      onClick: () => go(panel),
    });
  }
  if (!archived && summary?.totalDueAmount && allow('payment:collect'))
    add('collect', 'Charge');
  if (lease.canSettle && allow('bill:manage')) add('incidental', 'Extra');
  if (
    !archived &&
    !lease.isVoided &&
    lease.terminatedAt &&
    check &&
    allow('meter:record')
  )
    add('meterMonths', 'Meter');
  if (deposit) add('deposit', 'Bankcard');
  if (canStartCheckout(lease, today, manage)) add('checkout', 'Receipt');
  if (moveIn) add('moveIn', 'Key');
  if (renew) add('renew', 'Loop');
  if (transfer) add(move ? 'handover' : 'transfer', 'Swap');
  if (manage && !move) add(checkout ? 'cancelPlan' : 'schedule', 'PlanExit');
  if (settlementNet != null) add('settlement', 'Receipt');
  if (canVoidCheckout) add('voidSettlement', 'Cancel');
  if (check && archived)
    related.push({
      id: 'archivedBills',
      label: panelTitles.archivedBills,
      icon: 'Bill',
      onClick: () => go('archivedBills'),
    });
  else if (check)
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
            tenantName: lease.tenant.name ?? '未登记姓名',
          },
        }),
    });
  related.push({
    id: 'history',
    label: '办理记录',
    icon: 'History',
    onClick: () => go('history'),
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

  const canDelete =
    !lease.transferFromLeaseId &&
    !lease.transferSuccessorId &&
    allow('data:purge');
  const format = (amount?: number) =>
    amount == null ? undefined : money(amount).replace(/\.00$/, '');
  const monthlyRent =
    summary?.monthlyRent ??
    lease.rentAmount /
      { MONTHLY: 1, QUARTERLY: 3, YEARLY: 12 }[lease.rentCycle];
  return (
    <div>
      <DetailSummary
        actions={
          <Button
            appearance="plain"
            className="tw:shrink-0 tw:text-inverse tw:bg-inverse/15 tw:rounded-control tw:text-caption tw:px-sm tw:min-h-hit"
            onClick={() => go('contract')}
          >
            {panelTitles.contract}
          </Button>
        }
        kind="lease"
        title={lease.tenant.name ?? '未登记姓名'}
        description={title}
        icon="File"
      >
        <Flex gap="sm" wrap className="tw:mt-md">
          <Tag
            tone={
              contract === 'active'
                ? 'success'
                : contract === 'expired'
                  ? 'warning'
                  : 'neutral'
            }
          >
            合同 ·{' '}
            <span>
              {lease.isVoided
                ? '已作废'
                : { active: '生效', expired: '到期', terminated: '终止' }[
                    contract
                  ]}
            </span>
          </Tag>
          <Tag tone={lease.occupiesRoom ? 'info' : 'neutral'}>
            入住 · <span>{stage}</span>
          </Tag>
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
          outstanding={
            archived
              ? '已交割'
              : unverified.data?.total
                ? '待核对'
                : check && !unverified.data
                  ? '—'
                  : format(summary?.totalDueAmount)
          }
        />
      </DetailSummary>
      {pendingUtilities.isError && <p>待确认水电读取失败，请刷新重试。</p>}
      {!!meters?.length && (
        <Disclosure summary={'待确认水电 · ' + meters.length + ' 笔'}>
          {meters.map((row) => (
            <Button
              key={row.id}
              appearance="link"
              onClick={() => inspect(row.id)}
            >
              {row.name} · {row.periodStart.slice(0, 10)} 至{' '}
              {row.periodEnd.slice(0, 10)}
            </Button>
          ))}
        </Disclosure>
      )}
      {fee && (
        <Drawer title="水电费用详情" onClose={() => inspect('')}>
          <BillDetail id={apartmentId} item={fee} inspect={inspect} />
        </Drawer>
      )}
      {unverified.isError && <p>期初金额读取失败，请刷新重试。</p>}
      {unverified.data?.total ? (
        <Disclosure summary={'期初待核对 · ' + unverified.data.total + ' 笔'}>
          <p>历史已收尚未核实，以下费用暂不能收款。</p>
          {unverified.data.items.map((b) => (
            <p key={b.id}>
              {b.name} · {b.ref} · 原应收{' '}
              {b.totalAmount == null ? '待确认' : money(b.totalAmount)}
            </p>
          ))}
          {unverified.data.total > unverified.data.items.length && (
            <p>仅显示前 {unverified.data.items.length} 笔</p>
          )}
        </Disclosure>
      ) : null}
      {reminders.length > 0 && (
        <p className="tw:mt-md tw:text-caption tw:text-secondary">
          {reminders.join('')}
        </p>
      )}
      {(items.length > 0 || canDelete) && (
        <>
          <h3 className="tw:mt-lg">业务办理</h3>
          <ActionGrid gapBefore="sm" items={items}>
            {' '}
            {canDelete && (
              <DeleteRecord
                trigger="grid"
                apartmentId={apartmentId}
                title="删除租约"
                subject={
                  lease.room.roomNo +
                  ' · ' +
                  (lease.tenant.name ?? '未登记姓名') +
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
          </ActionGrid>
        </>
      )}
      <h3 className="tw:mt-lg">相关信息</h3>
      <ActionGrid
        gapBefore="sm"
        secondary={!!primaryAction(items)}
        items={related}
      />
    </div>
  );
}
