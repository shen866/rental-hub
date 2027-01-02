import {
  billsControllerStatements,
  type StatementRowDto,
} from '@rental-hub/api-client';
import { useRead } from '../../auth/useRead';
import { money } from '../../lib/money';
import { Notice } from '../../components/business';

type Priority = Pick<StatementRowDto, 'id' | 'ref' | 'collectibleAmount'>;

/** 仅超过所选待收或未指定账单时补查其余待收。实际分摊仍由提交时的账务规则决定。 */
export function CollectionPreview({
  apartmentId,
  leaseId,
  selected,
  amount,
}: {
  apartmentId: string;
  leaseId: string;
  selected: Priority[];
  amount: number;
}) {
  const cents = Math.round(amount * 100);
  const selectedIds = new Set(selected.map((item) => item.id));
  const preferred = selected.reduce(
    (sum, item) => sum + Math.round(item.collectibleAmount * 100),
    0,
  );
  const overflow = cents > preferred;
  const others = useRead(
    apartmentId,
    ['other-collectible', leaseId, [...selectedIds]],
    async (request) => {
      let sum = 0;
      for (let page = 1; ; page++) {
        const { data } = await billsControllerStatements(
          { leaseId, view: 'COLLECTIBLE', page, pageSize: 20 },
          request,
        );
        for (const item of data.items)
          if (!selectedIds.has(item.id))
            sum += Math.round(item.collectibleAmount * 100);
        if (!data.items.length || page * 20 >= data.total) return { data: sum };
      }
    },
    overflow,
  );
  if (!Number.isSafeInteger(cents) || cents <= 0) return null;
  const residual = cents - preferred - (others.data ?? 0);
  let left = cents;
  const allocation = selected.map((item) => {
    const paid = Math.min(left, Math.round(item.collectibleAmount * 100));
    left -= paid;
    return { ...item, paid };
  });
  return (
    <div role="status" className="tw:text-caption tw:tabular-nums">
      {selected.length > 1 &&
        allocation.map((item) => (
          <p key={item.id}>
            {item.ref} · 预计抵扣 {money(item.paid / 100)}
          </p>
        ))}
      {cents < preferred && (
        <p>所选账单还差 {money((preferred - cents) / 100)}</p>
      )}
      {overflow &&
        (others.error ? (
          <Notice error={others.error} retry={() => void others.refetch()} />
        ) : others.data == null ? (
          <p>正在核对同租约待收…</p>
        ) : (
          <>
            {others.data > 0 && (
              <p>
                按账期抵扣其他待收{' '}
                {money(Math.min(cents - preferred, others.data) / 100)}
              </p>
            )}
            <p>
              {residual > 0
                ? '预计留作预付 ' + money(residual / 100)
                : '本租约预计剩余待收 ' + money(-residual / 100)}
              ，不追缴核销尾款。
            </p>
          </>
        ))}
    </div>
  );
}
