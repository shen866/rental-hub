import {
  paymentsControllerList,
  disbursementsControllerList,
  type FlowEntryDto,
} from '@rental-hub/api-client';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import {
  methods,
  DetailSummary,
  OperationError,
} from '../../components/business';
import { Card, Button, Drawer, Info, Flex } from '../../components/ui';
import { money } from '../../lib/money';
import { useRead } from '../../auth/useRead';
import { ReferenceNumber } from '../../components/business/ReferenceNumber';
import { Paid } from '../expenses/Paid';
import { PaymentActions } from './PaymentActions';

/** 反向交易可回看原单，写操作始终以原单的实时余额和权限为准。 */
export function FlowDetail({
  id,
  row,
  close,
}: {
  id: string;
  row: FlowEntryDto;
  close: () => void;
}) {
  const { can, label } = useScope();
  const [original, show] = useState(false);
  const target = original && row.original ? row.original : row.id;
  const expense = row.source === 'expense';
  const payment = useRead(
    id,
    ['flowPayment', target],
    (r) => paymentsControllerList({ paymentId: target }, r),
    row.source === 'payment' || (original && row.source === 'refund'),
  );
  const paid = useRead(
    id,
    ['flowExpense', target],
    (r) => disbursementsControllerList({ disbursementId: target }, r),
    expense,
  );
  const p = payment.data?.items[0];
  const d = paid.data?.items[0];
  const amount = original
    ? (p?.amount ?? (d ? -d.amount : undefined))
    : row.amount;
  const date = original ? (p?.paidAt ?? d?.paidAt) : row.at;
  return (
    <Drawer
      title={original ? '原流水' : '流水详情'}
      grouped
      onBack={original ? () => show(false) : undefined}
      onClose={close}
    >
      <Flex direction="column" gap="card-gap">
        <DetailSummary
          kind="fin"
          icon="Flow"
          title={label(id) + ' · ' + (original ? '原交易' : row.kind)}
          description={
            date &&
            new Date(date).toLocaleString('zh-CN', {
              timeZone: 'Asia/Shanghai',
            })
          }
        >
          <strong className="tw:block tw:text-page-title">
            {amount == null ? '—' : (amount > 0 ? '+' : '') + money(amount)}
          </strong>
        </DetailSummary>
        <Card stack>
          <Info label="摘要">{row.title || row.kind}</Info>
          {!p && !d && <ReferenceNumber label="流水编号" value={target} />}
          <Info label="方式">
            {original
              ? p
                ? methods[p.method]
                : d
                  ? methods[d.method]
                  : '—'
              : row.method}
          </Info>
          {!p && !d && !original && row.note && <p>{row.note}</p>}
          {row.original && !original && (
            <Button appearance="soft" onClick={() => show(true)}>
              查看原流水
            </Button>
          )}
          {expense ? (
            <Link to={'/expenses?apt=' + id + '&item=' + row.reference}>
              查看关联应付 ›
            </Link>
          ) : row.source === 'booking' ? (
            <Link to="/recruit?view=bookings">查看预订 ›</Link>
          ) : row.source === 'exit' ? (
            <Link to={'/contracts?apt=' + id + '&item=' + row.reference}>
              查看退出记录 ›
            </Link>
          ) : (
            can(id, 'lease:view') && (
              <Link
                to="/leases"
                state={{ id: row.reference, apartmentId: id, history: true }}
              >
                查看租约记录 ›
              </Link>
            )
          )}
        </Card>
        <OperationError error={payment.error ?? paid.error} />
        {p && (
          <>
            <Card stack>
              {p.allocations?.map((a) => (
                <Info key={a.id} label={a.refundId ? '退回核销' : '账单分摊'}>
                  {a.bill?.ref ?? a.billId} · {money(a.amount)}
                </Info>
              ))}
              <Info label="未分配">{money(p.unallocatedAmount)}</Info>
            </Card>
            <PaymentActions id={id} row={p} />
          </>
        )}
        {d && <Paid detail id={id} row={d} />}
      </Flex>
    </Drawer>
  );
}
