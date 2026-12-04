import { Card, Collapse, ErrorBlock } from 'antd-mobile';
import { useMasterLeasesControllerGetHandover } from '@rental-hub/api-client';
import { formatDate, formatMoney, getErrorMessage } from '../../../lib/format';

/** 逐户展示接手房东确认时的租约和资金明细。 */
export default function HandoverArchive({ id }: { id: string }) {
  const query = useMasterLeasesControllerGetHandover(id);
  if (query.error)
    return <ErrorBlock description={getErrorMessage(query.error)} />;
  const record = query.data?.data;
  if (!record) return null;
  return (
    <Card
      className="card-frame border border-solid border-line rounded-ui-card shadow-ui-card"
      headerClassName="section-heading"
      title={<h2>交割档案</h2>}
    >
      <p>
        {formatDate(record.handedOverAt)} · 接手房东 {record.recipient} ·
        在住租约 {record.leases.length} 份
      </p>
      {record.note && <p>{record.note}</p>}
      <Collapse className="card-full-width">
        {record.leases.map((lease) => (
          <Collapse.Panel
            key={lease.leaseRef}
            title={`${lease.roomNo} · ${lease.tenantName} · ${lease.leaseRef}`}
          >
            <p>
              房租押金 {formatMoney(lease.roomDeposit)} · 钥匙押金
              {formatMoney(lease.keyDeposit)} · 未分配实收
              {formatMoney(lease.unallocatedAmount)}
            </p>
            {lease.bills.map((bill) => (
              <p key={bill.ref}>
                {bill.ref} · {bill.name} · {bill.periodStart} 至{bill.periodEnd}{' '}
                · 应收 {formatMoney(bill.amount)} · 已核销
                {formatMoney(bill.paidAmount)}
              </p>
            ))}
          </Collapse.Panel>
        ))}
      </Collapse>
    </Card>
  );
}
