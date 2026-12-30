import { paymentsControllerList } from '@rental-hub/api-client';
import { methods, Notice } from '../../components/business';
import { Button, LoadingState } from '../../components/ui';
import { money } from '../../lib/money';
import { useRead } from '../../auth/useRead';
import { PaymentActions } from './PaymentActions';

/** 从月报按原收款主键读取完整分摊，不以金额推断来源。 */
export function PaymentDetail({
  id,
  item,
  inspect,
}: {
  id: string;
  item: string;
  inspect: (item: string) => void;
}) {
  const query = useRead(id, ['payment', item], (r) =>
    paymentsControllerList({ paymentId: item }, r),
  );
  const row = query.data?.items[0];
  if (!row)
    return query.isPending ? (
      <LoadingState>正在读取…</LoadingState>
    ) : (
      <Notice message="原流水不可用" error={query.error} />
    );
  return (
    <>
      <h3>
        {money(row.amount)} · {methods[row.method]}{' '}
        {row.reversedAt ? '已冲正' : ''}
      </h3>
      {row.allocations?.map((a) => (
        <Button appearance="link" key={a.id} onClick={() => inspect(a.billId)}>
          {a.bill?.name} · 分摊 {money(a.amount)} ›
        </Button>
      ))}
      <PaymentActions id={id} row={row} />
    </>
  );
}
