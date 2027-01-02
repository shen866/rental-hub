import {
  paymentsControllerListRefunds,
  type Payment,
} from '@rental-hub/api-client';
import { useState, type ReactNode } from 'react';
import { ReferenceNumber } from '../../components/business/ReferenceNumber';
import { businessDay } from '../../lib/today';
import { createPortal } from 'react-dom';
import { useScope } from '../../auth/useScope';
import { methods, Notice } from '../../components/business';
import { ActionGrid, type Action, Drawer, Flex } from '@rental-hub/ui';
import { money } from '../../lib/money';
import { useRead } from '../../auth/useRead';

import { RefundPayment } from './RefundPayment';
import { ReversePayment } from './ReversePayment';

type TaskId = 'refund' | 'reverse' | 'history';
type Task = Pick<Action, 'icon' | 'label'> & {
  id: TaskId;
  render: (close: () => void) => ReactNode;
};

/** 按原交易核算可退金额。已退过的收款不再提供整笔冲正。 */
export function PaymentActions({
  id,
  row,
  refundableAmount,
  readOnly = false,
  secondary = false,
}: {
  readOnly?: boolean;
  secondary?: boolean;
  id: string;
  row: Payment;
  /** 账单详情的 row.amount 仅为本单分摊，整笔余额由服务端提供。 */
  refundableAmount?: number;
}) {
  const { can, label } = useScope();
  const [openTask, setOpenTask] = useState<TaskId>();
  const refunds = useRead(
    id,
    ['refunds', row.id],
    (r) => paymentsControllerListRefunds(row.id, r),
    row.amount > 0,
  );
  const available =
    refundableAmount ??
    Math.round(
      (row.amount - (refunds.data ?? []).reduce((n, f) => n + f.amount, 0)) *
        100,
    ) / 100;
  const tasks: Task[] = [];
  if (
    !readOnly &&
    can(id, 'payment:refund') &&
    refunds.data &&
    available > 0 &&
    !row.reversedAt &&
    !row.reversalOfId
  ) {
    tasks.push({
      id: 'refund',
      label: '原款退款',
      icon: 'Outgo',
      render: (close) => (
        <RefundPayment
          id={id}
          close={close}
          paymentId={row.id}
          available={available}
        />
      ),
    });
    if (!refunds.data.length)
      tasks.push({
        id: 'reverse',
        label: '收款冲正',
        icon: 'Reset',
        render: (close) => (
          <ReversePayment
            id={id}
            close={close}
            paymentId={row.id}
            amount={available}
          />
        ),
      });
  }
  const records = (
    <>
      {refunds.data?.length && !row.reversedAt ? (
        <p>
          原收款{' '}
          {money(
            available +
              refunds.data.reduce((sum, item) => sum + item.amount, 0),
          )}{' '}
          · 退款后净收 {money(available)}
        </p>
      ) : null}
      {refunds.data?.map((f) => (
        <small key={f.id}>
          退款 {money(f.amount)} · {methods[f.method]} ·{' '}
          {businessDay(f.refundedAt)} · {f.id}
          {f.note && ' · ' + f.note}
        </small>
      ))}
    </>
  );
  if (!readOnly && refunds.data?.length)
    tasks.push({
      id: 'history',
      label: '退款记录',
      icon: 'History',
      render: () => records,
    });
  const current = tasks.find((task) => task.id === openTask);
  const close = () => setOpenTask(undefined);
  const subject = (
    <>
      {label(id)} · {refundableAmount == null ? '收款' : '本单分摊'}{' '}
      {money(row.amount)} · {methods[row.method]} · 流水 {row.id}
    </>
  );
  return (
    <Flex direction="column" gap="card-gap">
      {row.reversedAt && <p>整笔冲正后净收 {money(0)}</p>}
      {row.note && <small>{row.note}</small>}
      <ReferenceNumber label="收款流水编号" value={row.id} />
      {row.reversalOfId && (
        <ReferenceNumber label="原流水编号" value={row.reversalOfId} />
      )}
      {refunds.error && (
        <Notice
          error={refunds.error}
          busy={refunds.isFetching}
          retry={() => void refunds.refetch()}
        />
      )}
      {readOnly && records}
      <ActionGrid
        gapBefore="none"
        secondary={secondary}
        items={tasks.map(({ id: taskId, icon, label }) => ({
          id: taskId,
          danger: taskId === 'refund' || taskId === 'reverse',
          icon,
          label,
          onClick: () => setOpenTask(taskId),
        }))}
      />
      {current &&
        createPortal(
          <Drawer title={current.label} onBack={close} onClose={close}>
            <div className="tw:grid tw:gap-md tw:wrap-anywhere">
              <div className="tw:text-caption tw:text-secondary">{subject}</div>
              {current.render(close)}
            </div>
          </Drawer>,
          document.body,
        )}
    </Flex>
  );
}
