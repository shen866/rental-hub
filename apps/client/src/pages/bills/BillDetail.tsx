import { BillHistory } from './BillHistory';
import type { StatementOperation } from './statementOperations';
import { billsControllerGetById } from '@rental-hub/api-client';
import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useScope } from '../../auth/useScope';
import { methods, Notice } from '../../components/business';
import {
  ActionGrid,
  type Action,
  Button,
  Disclosure,
  Drawer,
  Empty,
  LoadingState,
} from '@rental-hub/ui';
import { money } from '../../lib/money';
import { useRead } from '../../auth/useRead';
import { statuses } from './billStatuses';
import { PaymentActions } from './PaymentActions';

import { RetryBilling } from './RetryBilling';
import { AdjustBill } from './AdjustBill';
import { RecordBillRefund } from './RecordBillRefund';
import { RestoreBill } from './RestoreBill';
import { WriteOffBill } from './WriteOffBill';
import { VoidBill } from './VoidBill';

type TaskId =
  | 'retry'
  | 'adjust'
  | 'payout'
  | 'restore'
  | 'writeOff'
  | 'void'
  | 'payments'
  | 'history';
type Task = Pick<Action, 'icon' | 'label'> & {
  id: TaskId;
  render: (close: () => void) => ReactNode;
};

/** 调整生成差额单，分别展示原费用、差额、实退及办理轨迹。 */
export function BillDetail({
  id,
  item,
  inspect,
  operation,
  done,
}: {
  operation?: StatementOperation;
  done?: () => void;
  id: string;
  item: string;
  inspect: (bill: string) => void;
}) {
  const { can, label } = useScope();
  const [openTask, setOpenTask] = useState<TaskId>();
  const bill = useRead(id, ['bill', item], (r) =>
    billsControllerGetById(item, r),
  );

  const b = bill.data;
  if (!b)
    return bill.error ? (
      <Notice error={bill.error} />
    ) : (
      <LoadingState>读取费用中…</LoadingState>
    );
  const subject = (
    <>
      {label(id)} · {b.name} · {b.ref} · 应收{' '}
      {b.totalAmount == null ? '待确认' : money(b.totalAmount)} · 已收{' '}
      {money(b.paidAmount)}
    </>
  );
  const records = <BillHistory id={id} item={item} />;
  const payments = (
    <>
      {b.payments.map((p) => (
        <Disclosure
          key={p.id}
          open
          summary={
            <>
              {p.reversedAt ? '已冲正' : '收付'} · {money(p.amount)} ·{' '}
              {methods[p.method]}
            </>
          }
        >
          <PaymentActions
            secondary
            id={id}
            row={p}
            refundableAmount={p.refundableAmount}
            readOnly={openTask === 'history'}
          />
        </Disclosure>
      ))}
      {!b.payments.length && <Empty>暂无收付流水</Empty>}
    </>
  );
  const tasks: Task[] = [];
  const retryableMeter =
    (b.status === 'VOID' || b.status === 'PENDING') &&
    b.category === 'UTILITY' &&
    !!b.meterType &&
    !b.adjustmentType &&
    (b.source === 'INITIAL' || b.source === 'PERIODIC');
  if (retryableMeter && can(id, 'bill:manage'))
    tasks.push({
      id: 'retry',
      label: '重试计费',
      icon: 'Reset',
      render: (close) => <RetryBilling id={id} close={close} item={item} />,
    });
  if (b.status !== 'VOID') {
    if (can(id, 'bill:adjust'))
      tasks.push({
        id: 'adjust',
        label: '调整费用',
        icon: 'EditS',
        render: (close) => (
          <AdjustBill id={id} close={close} item={item} revision={b.revision} />
        ),
      });
    if (b.refundAvailable > 0 && can(id, 'payment:refund'))
      tasks.push({
        id: 'payout',
        label: '登记退付',
        icon: 'Outgo',
        render: (close) => (
          <RecordBillRefund
            id={id}
            close={close}
            item={item}
            refundAvailable={b.refundAvailable}
          />
        ),
      });
    if (
      can(id, 'bill:write_off') &&
      b.status === 'WRITTEN_OFF' &&
      b.recoverableAmount > 0
    )
      tasks.push({
        id: 'restore',
        label: '恢复账单',
        icon: 'Reset',
        render: (close) => (
          <RestoreBill
            id={id}
            close={close}
            item={item}
            recoverableAmount={b.recoverableAmount}
          />
        ),
      });
    if (can(id, 'bill:write_off') && b.collectibleAmount > 0)
      tasks.push({
        id: 'writeOff',
        label: '核销尾款',
        icon: 'Receipt',
        render: (close) => <WriteOffBill id={id} close={close} item={item} />,
      });
    if (can(id, 'bill:void'))
      tasks.push({
        id: 'void',
        label: '作废费用',
        icon: 'Cancel',
        render: (close) => <VoidBill id={id} close={close} item={item} />,
      });
  }
  if (operation === 'refund')
    return (
      <>
        {subject}
        {payments}
      </>
    );
  if (operation && done) {
    const active = tasks.find((t) => t.id === operation);
    return (
      <>
        {subject}
        {active ? (
          active.render(done)
        ) : (
          <p>当前费用不支持此操作，请返回重新选择。</p>
        )}
      </>
    );
  }
  if (b.payments.length)
    tasks.push({
      id: 'payments',
      label: '收付流水',
      icon: 'Flow',
      render: () => payments,
    });
  tasks.push({
    id: 'history',
    label: '变更记录',
    icon: 'History',
    render: () => (
      <>
        {records}
        {b.payments.length > 0 && payments}
      </>
    ),
  });
  const current = tasks.find((task) => task.id === openTask);
  const close = () => setOpenTask(undefined);
  return (
    <>
      <h3>
        {b.name} · {statuses[b.status]}
      </h3>
      <small>
        {b.ref} · {b.periodStart?.slice(0, 10)} 至 {b.periodEnd?.slice(0, 10)}
      </small>
      <p>
        应收 {b.totalAmount == null ? '待确认' : money(b.totalAmount)} · 已收{' '}
        {money(b.paidAmount)} · 抵扣 {money(b.settlementOffsetAmount)}
      </p>
      {b.confirmationReason && <p>{b.confirmationReason}</p>}
      {b.note && <p className="tw:wrap-anywhere">备注：{b.note}</p>}
      {b.originalBill && (
        <Button appearance="link" onClick={() => inspect(b.originalBill.id)}>
          原单 {b.originalBill.ref}
        </Button>
      )}
      {b.adjustmentBills.map((x) => (
        <Button appearance="link" key={x.id} onClick={() => inspect(x.id)}>
          差额单 {x.ref} · {money(x.totalAmount)}
        </Button>
      ))}
      <ActionGrid
        items={tasks.map(({ id: taskId, icon, label }) => ({
          id: taskId,
          danger:
            taskId === 'writeOff' || taskId === 'void' || taskId === 'payout',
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
    </>
  );
}
