import { billsControllerStatement } from '@rental-hub/api-client';
import { Notice } from '../../components/business';
import { Info, LoadingState } from '../../components/ui';
import { money } from '../../lib/money';
import { useRead } from '../../auth/useRead';
import { statuses } from './billStatuses';

/** 按当前公寓和整单编号读取明细，收款表单保留在原抽屉。 */
export function InvoiceDetails({
  apartmentId,
  item,
  tenant,
}: {
  apartmentId: string;
  item: string;
  tenant?: string | null;
}) {
  const query = useRead(apartmentId, ['statement', item], (r) =>
    billsControllerStatement(item, r),
  );
  const b = query.data;
  if (!b)
    return query.error ? (
      <Notice error={query.error} retry={() => void query.refetch()} />
    ) : (
      <LoadingState>读取账单中…</LoadingState>
    );
  return (
    <div>
      <Info label="账单编号">{b.ref}</Info>
      <Info label="租客">{tenant || '—'}</Info>
      <Info label="应收日">{b.dueDate}</Info>
      {b.fees.map((f) => (
        <Info key={f.id} label={f.name}>
          {statuses[f.status]} ·{' '}
          {f.totalAmount == null ? '待确认' : money(f.totalAmount)}
        </Info>
      ))}
      <Info label="已收款">{money(b.paidAmount)}</Info>
      <Info label="剩余应收">{money(b.collectibleAmount)}</Info>
    </div>
  );
}
