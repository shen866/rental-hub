import { ReviseRecurringFee } from './ReviseRecurringFee';
import { unbilledCharge } from './recurringRules';
import {
  leaseChargesControllerSummary,
  type LeaseDetailResponseDto,
} from '@rental-hub/api-client';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useScope } from '../../auth/useScope';
import { Notice } from '../../components/business';
import {
  ActionGrid,
  Drawer,
  Info,
  type Action,
  Empty,
  LoadingState,
} from '../../components/ui';
import { money } from '../../lib/money';
import { useRead } from '../../auth/useRead';
import { AddRecurringFee } from './AddRecurringFee';
import { StopRecurringFee } from './StopRecurringFee';
const titles = {
  create: '新增费用',
  stop: '停用费用',
  price: '调整月费',
  remove: '删除未出账费用',
};
/** 合同内费用随条款展示，合同外服务按月开通、停用。 */
export default function Recurring({
  lease,
  apartmentId,
  today,
}: {
  lease: LeaseDetailResponseDto;
  apartmentId: string;
  today: string;
}) {
  const { can, label } = useScope();

  const { id } = lease;
  const manage = lease.canSettle && can(apartmentId, 'bill:manage');
  const [openTask, setOpenTask] = useState<keyof typeof titles>();
  const startDate =
    today < lease.startDate.slice(0, 10) ? lease.startDate.slice(0, 10) : today;
  const query = useRead(
    apartmentId,
    ['lease-fees', id],
    (r) => leaseChargesControllerSummary(id, r),
    can(apartmentId, 'bill:view'),
  );
  const charges = query.data?.charges ?? [];
  const active = charges.filter((c) => !c.stopDate);
  const fees = lease.effectiveFees ?? lease.fees;
  const items: Action[] = [];
  if (manage && query.data) {
    items.push({
      id: 'create',
      icon: 'Extra',
      label: titles.create,
      onClick: () => setOpenTask('create'),
    });
    if (active.length)
      items.push({
        id: 'stop',
        icon: 'Cancel',
        label: titles.stop,
        danger: true,
        onClick: () => setOpenTask('stop'),
      });
  }
  const priced = charges.filter((c) => !c.stopDate || c.stopDate > today);
  const removable = charges.filter((c) => unbilledCharge(lease.startDate, c));
  if (lease.canSettle && !query.error && can(apartmentId, 'bill:view')) {
    if (priced.length && (manage || can(apartmentId, 'bill:adjust')))
      items.push({
        id: 'price',
        label: titles.price,
        icon: 'EditS',
        onClick: () => setOpenTask('price'),
      });
    if (removable.length && can(apartmentId, 'data:purge'))
      items.push({
        id: 'remove',
        label: titles.remove,
        danger: true,
        icon: 'Cancel',
        onClick: () => setOpenTask('remove'),
      });
  }
  const close = () => setOpenTask(undefined);
  const subject = (
    <>
      {label(apartmentId)} · {lease.tenant.name ?? '未登记姓名'} ·{' '}
      {lease.room.roomNo} · {lease.ref}
      <p>变更自下次出账起生效，不影响已出账金额。</p>
    </>
  );
  return (
    <>
      <h3>
        {lease.tenant.name ?? '未登记姓名'} · {lease.room.roomNo} · {lease.ref}
      </h3>
      {query.isLoading && <LoadingState>正在读取费用…</LoadingState>}
      {fees.map((f) => (
        <Info key={f.name} label={f.name}>
          {money(f.amount)} / 期 · 合同内
        </Info>
      ))}
      {charges.map((c) => (
        <Info key={c.id} label={c.name}>
          {money(c.monthlyAmount)} / 月{' '}
          {c.stopDate
            ? c.stopDate > today
              ? '· ' + c.stopDate + ' 停用'
              : '· 已停用'
            : ''}
        </Info>
      ))}
      {!fees.length && query.data && !query.error && !charges.length && (
        <Empty>暂无约定费用</Empty>
      )}
      {query.error && (
        <Notice
          error={query.error}
          busy={query.isFetching}
          retry={() => void query.refetch()}
        />
      )}
      <ActionGrid items={items} />
      {openTask &&
        items.some((item) => item.id === openTask) &&
        createPortal(
          <Drawer
            grouped
            title={titles[openTask]}
            onBack={close}
            onClose={close}
          >
            <div className="tw:grid tw:gap-md tw:wrap-anywhere">
              <div className="tw:text-caption tw:text-secondary">{subject}</div>
              {openTask === 'create' ? (
                <AddRecurringFee
                  id={id}
                  apartmentId={apartmentId}
                  close={close}
                  changed={query.refetch}
                  startDate={startDate}
                />
              ) : openTask === 'stop' ? (
                <StopRecurringFee
                  id={id}
                  apartmentId={apartmentId}
                  close={close}
                  changed={query.refetch}
                  today={today}
                  active={active}
                />
              ) : (
                <ReviseRecurringFee
                  apartmentId={apartmentId}
                  leaseId={id}
                  remove={openTask === 'remove'}
                  charges={openTask === 'remove' ? removable : priced}
                  close={close}
                />
              )}
            </div>
          </Drawer>,
          document.body,
        )}
    </>
  );
}
