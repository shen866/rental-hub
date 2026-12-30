import {
  paymentsControllerList,
  disbursementsControllerList,
  type FlowEntryDto,
} from '@rental-hub/api-client';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import { methods, DetailSummary, Notice } from '../../components/business';
import {
  Card,
  type Action,
  ActionGrid,
  Drawer,
  Info,
  Flex,
} from '../../components/ui';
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
  const navigate = useNavigate();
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
  const links: Action[] = [];
  if (row.original && !original)
    links.push({
      id: 'original',
      label: '查看原流水',
      icon: 'Flow',
      onClick: () => show(true),
    });
  if (expense)
    links.push({
      id: 'expense',
      label: '查看关联应付',
      icon: 'Outgo',
      onClick: () =>
        void navigate('/expenses?apt=' + id + '&item=' + row.reference),
    });
  else if (row.source === 'booking')
    links.push({
      id: 'booking',
      label: '查看预订',
      icon: 'Book',
      onClick: () => void navigate('/recruit?view=bookings'),
    });
  else if (row.source === 'exit')
    links.push({
      id: 'exit',
      label: '查看退出记录',
      icon: 'History',
      onClick: () =>
        void navigate('/contracts?apt=' + id + '&item=' + row.reference),
    });
  else if (can(id, 'lease:view'))
    links.push({
      id: 'lease',
      label: '查看租约记录',
      icon: 'History',
      onClick: () =>
        void navigate('/leases', {
          state: { id: row.reference, apartmentId: id, history: true },
        }),
    });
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
        </Card>
        <ActionGrid gapBefore="none" items={links} />
        {payment.error ? (
          <Notice
            error={payment.error}
            busy={payment.isFetching}
            retry={() => void payment.refetch()}
          />
        ) : (
          paid.error && (
            <Notice
              error={paid.error}
              busy={paid.isFetching}
              retry={() => void paid.refetch()}
            />
          )
        )}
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
            <PaymentActions secondary={links.length > 0} id={id} row={p} />
          </>
        )}
        {d && <Paid detail id={id} row={d} />}
      </Flex>
    </Drawer>
  );
}
