import { billsControllerListHandover } from '@rental-hub/api-client';
import { Card, LoadingState } from '@rental-hub/ui';
import { useRead } from '../../../auth/useRead';
import { allPages } from '../../../lib/allPages';
import { money } from '../../../lib/money';
import { statuses } from '../../bills/billStatuses';

export function ArchivedBills({
  apartmentId,
  leaseId,
}: {
  apartmentId: string;
  leaseId: string;
}) {
  const bills = useRead(
    apartmentId,
    ['archivedBills', leaseId],
    async (request) => ({
      data: await allPages((page, pageSize) =>
        billsControllerListHandover(leaseId, { page, pageSize }, request),
      ),
    }),
  );
  if (bills.isError) return <p role="alert">历史账单读取失败，请刷新重试。</p>;
  if (!bills.data) return <LoadingState>正在读取历史账单</LoadingState>;
  return (
    <>
      <p>经营权已交割，原账只供查阅，不能收款或调整差额。</p>
      {!bills.data.length && <p>暂无历史账单</p>}
      {bills.data.map((bill) => (
        <Card key={bill.id}>
          <h3>
            {bill.name} · {statuses[bill.status]}
          </h3>
          <p>
            {bill.billingDate.slice(0, 10)} · {bill.ref}
          </p>
          <p>
            原账金额{' '}
            {bill.totalAmount == null ? '待确认' : money(bill.totalAmount)} ·
            已收 {money(bill.paidAmount)}
          </p>
          {bill.settlementOffsetAmount !== 0 && (
            <p>结算抵扣 {money(bill.settlementOffsetAmount)}</p>
          )}
        </Card>
      ))}
    </>
  );
}
