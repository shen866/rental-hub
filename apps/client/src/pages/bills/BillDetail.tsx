import {
  billsControllerCreateDifference,
  billsControllerGetById,
  billsControllerHistory,
  billsControllerRecordRefund,
  billsControllerRestore,
  billsControllerRetryBilling,
  billsControllerVoid,
  billsControllerWriteOff,
  type CreateBillDifferenceDto,
} from '@rental-hub/api-client';
import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useScope } from '../../auth/useScope';
import {
  Amount,
  PaymentMethodField,
  methods,
  Notice,
  OperatingAction,
  OperationError,
  Reason,
} from '../../components/business';
import {
  ActionGrid,
  type Action,
  Button,
  Choice,
  Disclosure,
  Drawer,
  FormItem,
} from '../../components/ui';
import { money } from '../../lib/money';
import { read, receipt, useRead } from '../../lib/operations';
import { statuses } from './billStatuses';
import { PaymentActions } from './PaymentActions';

type Task = Pick<Action, 'icon' | 'label'> & {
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
  operation?: string;
  done?: () => void;
  id: string;
  item: string;
  inspect: (bill: string) => void;
}) {
  const { can, label } = useScope();
  const [openTask, setOpenTask] = useState<string>();
  const bill = useRead(id, ['bill', item], (r) =>
    billsControllerGetById(item, r),
  );
  const history = useRead(id, ['billLog', item], (r) =>
    billsControllerHistory(item, r),
  );
  const b = bill.data;
  if (!b) return <Notice message="读取费用中…" error={bill.error} />;
  const subject = (
    <>
      {label(id)} · {b.name} · {b.ref} · 应收{' '}
      {b.totalAmount == null ? '待确认' : money(b.totalAmount)} · 已收{' '}
      {money(b.paidAmount)}
    </>
  );
  const records = (
    <>
      <OperationError error={history.error} />
      {history.data?.length === 0 && <p>暂无变更记录</p>}
      {history.data?.map((a) => (
        <small key={a.id}>
          {a.createdAt.slice(0, 10)} ·{' '}
          {a.action === 'RESTORE'
            ? '恢复账单'
            : a.action === 'WRITE_OFF'
              ? '核销尾款'
              : a.action}{' '}
          · {a.reason}
        </small>
      ))}
    </>
  );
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
          <PaymentActions id={id} row={p} readOnly={operation === '变更记录'} />
        </Disclosure>
      ))}
      {!b.payments.length && <p>暂无收付流水</p>}
    </>
  );
  if (operation === '变更记录')
    return (
      <>
        {subject}
        {records}
        {payments}
      </>
    );
  const tasks: Task[] = [];
  if (b.status !== 'VOID') {
    if (b.status === 'UNVERIFIED' && can(id, 'bill:manage'))
      tasks.push({
        label: '重试计费',
        icon: 'Reset',
        render: (close) => (
          <OperatingAction
            done={close}
            id={id}
            title="重试计费"
            run={(_, r) => billsControllerRetryBilling(item, r)}
          />
        ),
      });
    if (can(id, 'bill:adjust'))
      tasks.push({
        label: '调整费用',
        icon: 'EditS',
        render: (close) => (
          <OperatingAction
            done={close}
            id={id}
            title="开具差额单"
            run={(f, r, key) =>
              billsControllerCreateDifference(
                item,
                {
                  requestId: key,
                  revision: b.revision,
                  type: read(f, 'type') as CreateBillDifferenceDto['type'],
                  amount: Number(read(f, 'amount')),
                  reason: read(f, 'reason'),
                },
                r,
              )
            }
          >
            <FormItem label="调整方式">
              <Choice
                label="调整方式"
                name="type"
                options={[
                  { value: 'SUPPLEMENT', label: '补收' },
                  { value: 'REDUCTION', label: '减免' },
                  { value: 'REFUND', label: '退费' },
                ]}
              />
            </FormItem>
            <Amount />
            <Reason />
          </OperatingAction>
        ),
      });
    if (b.refundAvailable > 0 && can(id, 'payment:refund'))
      tasks.push({
        label: '登记退付',
        icon: 'Outgo',
        render: (close) => (
          <OperatingAction
            done={close}
            id={id}
            posting={['退付', item]}
            title="确认单据退付"
            run={(f, r, key) =>
              billsControllerRecordRefund(item, receipt(f, key), r)
            }
          >
            <Amount defaultValue={b.refundAvailable} max={b.refundAvailable} />
            <PaymentMethodField />
          </OperatingAction>
        ),
      });
    if (
      can(id, 'bill:write_off') &&
      b.status === 'WRITTEN_OFF' &&
      b.recoverableAmount > 0
    )
      tasks.push({
        label: '恢复账单',
        icon: 'Reset',
        render: (close) => (
          <OperatingAction
            done={close}
            id={id}
            title="确认恢复"
            confirm={'确认将 ' + money(b.recoverableAmount) + ' 恢复为应收？'}
            run={(f, r) =>
              billsControllerRestore(item, { note: read(f, 'reason') }, r)
            }
          >
            <Reason />
          </OperatingAction>
        ),
      });
    if (can(id, 'bill:write_off') && b.collectibleAmount > 0)
      tasks.push({
        label: '核销尾款',
        icon: 'Receipt',
        render: (close) => (
          <OperatingAction
            done={close}
            id={id}
            title="核销剩余欠款"
            confirm="确认将无法收回的余额转入核销损失？"
            run={(f, r) =>
              billsControllerWriteOff(item, { note: read(f, 'reason') }, r)
            }
          >
            <Reason />
          </OperatingAction>
        ),
      });
    if (can(id, 'bill:void'))
      tasks.push({
        label: '作废费用',
        icon: 'Cancel',
        render: (close) => (
          <OperatingAction
            done={close}
            id={id}
            title="确认作废"
            confirm="确认作废本项费用？"
            run={(_, r) => billsControllerVoid(item, r)}
          />
        ),
      });
  }
  if (operation === '账单退款')
    return (
      <>
        {subject}
        {payments}
      </>
    );
  if (operation && done) {
    const active = tasks.find((t) => t.label === operation);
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
    tasks.push({ label: '收付流水', icon: 'Flow', render: () => payments });
  tasks.push({ label: '变更记录', icon: 'History', render: () => records });
  const current = tasks.find((task) => task.label === openTask);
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
    </>
  );
}
