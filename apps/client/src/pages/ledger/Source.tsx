import {
  bookingsControllerList,
  leasesControllerGetById,
  type JournalEntryDto,
} from '@rental-hub/api-client';
import { useState } from 'react';
import { Notice } from '../../components/business';
import { ReferenceNumber } from '../../components/business/ReferenceNumber';
import { money } from '../../lib/money';
import { useRead } from '../../auth/useRead';
import { BillDetail } from '../bills/BillDetail';
import { PaymentDetail } from '../bills/PaymentDetail';
import { ExpenseDetail } from '../expenses/ExpenseDetail';
import { ContractDetail } from '../master-leases/ContractDetail';

export type Entry = JournalEntryDto & { id: string; name: string };

/** 原单抽屉与报表共享权限绑定；下钻不会重置账期、筛选或页码。 */
export function Source({ entry }: { entry: Entry }) {
  const { id, sourceType, sourceId } = entry;
  const [fee, select] = useState('');
  const [expense, change] = useState(sourceId);
  const lease = useRead(
    id,
    ['leaseSource', sourceId],
    (r) => leasesControllerGetById(sourceId, r),
    sourceType === 'lease',
  );
  const booking = useRead(
    id,
    ['bookingSource', sourceId],
    (r) => bookingsControllerList({ bookingId: sourceId }, r),
    sourceType === 'booking',
  );
  if (fee || sourceType === 'bill')
    return (
      <BillDetail
        id={id}
        key={fee || sourceId}
        item={fee || sourceId}
        inspect={select}
      />
    );
  if (sourceType === 'payment')
    return <PaymentDetail id={id} item={sourceId} inspect={select} />;
  if (sourceType === 'expense')
    return (
      <ExpenseDetail id={id} key={expense} item={expense} inspect={change} />
    );
  if (sourceType === 'master')
    return <ContractDetail id={id} item={sourceId} />;
  if (lease.error || booking.error)
    return <Notice error={lease.error ?? booking.error} />;
  const b = booking.data?.items[0];
  return (
    <>
      {lease.data && (
        <>
          <h3>
            {lease.data.ref} · {lease.data.room.roomNo} ·{' '}
            {lease.data.tenant.name ?? '未登记姓名'}
          </h3>
          {lease.data.deposits.map((d) => (
            <p key={d.id}>
              已收 {money(d.paidAmount)} · 已退 {money(d.refundedAmount)} · 抵扣{' '}
              {money(d.deductedAmount)}
            </p>
          ))}
        </>
      )}
      {b && (
        <p>
          {b.roomLabel} · {b.contactName} · 定金 {money(b.depositAmount)}
        </p>
      )}
      <ReferenceNumber label="原单编号" value={sourceId} />
    </>
  );
}
