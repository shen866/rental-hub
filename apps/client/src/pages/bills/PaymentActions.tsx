import {
  paymentsControllerListRefunds,
  paymentsControllerRefund,
  paymentsControllerReverse,
  type Payment,
} from '@rental-hub/api-client';
import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useScope } from '../../auth/useScope';
import {
  Amount,
  PaymentMethodField,
  methods,
  OperatingAction,
  OperationError,
  Reason,
} from '../../components/business';
import { ActionGrid, type Action, Drawer, Flex } from '../../components/ui';
import { money } from '../../lib/money';
import { read, receipt, useRead } from '../../lib/operations';

type Task = Pick<Action, 'icon' | 'label'> & {
  render: (close: () => void) => ReactNode;
};

/** 按原交易核算可退金额。已退过的收款不再提供整笔冲正。 */
export function PaymentActions({
  id,
  row,
  readOnly = false,
}: {
  readOnly?: boolean;
  id: string;
  row: Payment;
}) {
  const { can, label } = useScope();
  const [openTask, setOpenTask] = useState<string>();
  const refunds = useRead(
    id,
    ['refunds', row.id],
    (r) => paymentsControllerListRefunds(row.id, r),
    row.amount > 0,
  );
  const available =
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
      label: '原款退款',
      icon: 'Outgo',
      render: (close) => (
        <OperatingAction
          done={close}
          id={id}
          posting={['原款退款', row.id]}
          title="确认已退款"
          run={(f, r, key) =>
            paymentsControllerRefund(row.id, receipt(f, key), r)
          }
        >
          <Amount label="实退金额" max={available} defaultValue={available} />
          <PaymentMethodField />
        </OperatingAction>
      ),
    });
    if (!refunds.data.length)
      tasks.push({
        label: '收款冲正',
        icon: 'Reset',
        render: (close) => (
          <OperatingAction
            done={close}
            id={id}
            posting={['冲正收款', row.id, row.amount]}
            title="确认冲正收款"
            confirm={
              '确认整笔冲正 ' + money(row.amount) + '？仅适用于收款登记错误。'
            }
            run={(f, r) =>
              paymentsControllerReverse(row.id, { note: read(f, 'reason') }, r)
            }
          >
            <Reason />
          </OperatingAction>
        ),
      });
  }
  const records = (
    <>
      {refunds.data?.map((f) => (
        <small key={f.id}>
          退款 {money(f.amount)} · {methods[f.method]} ·{' '}
          {f.refundedAt.slice(0, 10)} · {f.id}
        </small>
      ))}
    </>
  );
  if (!readOnly && refunds.data?.length)
    tasks.push({ label: '退款记录', icon: 'History', render: () => records });
  const current = tasks.find((task) => task.label === openTask);
  const close = () => setOpenTask(undefined);
  const subject = (
    <>
      {label(id)} · 收款 {money(row.amount)} · {methods[row.method]} · 流水{' '}
      {row.id}
    </>
  );
  return (
    <Flex direction="column" gap="card-gap">
      <small>
        流水 {row.id}
        {row.reversalOfId && ' · 原流水 ' + row.reversalOfId} {row.note}
      </small>
      <OperationError error={refunds.error} />
      {readOnly && records}
      <ActionGrid
        items={tasks.map(({ icon, label }) => ({
          id: label,
          icon,
          label,
          onClick: () => setOpenTask(label),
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
