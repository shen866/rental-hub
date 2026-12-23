import { ExpensePayment } from './ExpensePayment';
import { UtilityMeter } from './UtilityMeter';
import {
  expensesControllerGetById,
  expensesControllerHistory,
  expensesControllerVoid,
  getExpensesControllerVoucherUrl,
  readAuthenticatedFile,
  type Expense,
} from '@rental-hub/api-client';
import { useMutation } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useScope } from '../../auth/useScope';
import {
  Notice,
  OperatingAction,
  OperationError,
} from '../../components/business';
import {
  ActionGrid,
  type Action,
  Button,
  Drawer,
  Flex,
  useDrawerBusy,
} from '../../components/ui';
import { money } from '../../lib/money';
import { useRead } from '../../lib/operations';
import { status, title } from './expenseSummary';
import { Manual } from './Manual';
import { Paid } from './Paid';

const balance = (e: Expense) =>
  Math.round((e.totalAmount - e.paidAmount - e.settlementOffsetAmount) * 100) /
  100;

type Task = Pick<Action, 'icon' | 'label'> & {
  render: (close: () => void) => ReactNode;
};

/** 使用最新应付余额，按正负方向单独判断收回和付款权限。 */
export function ExpenseDetail({
  id,
  item,
  inspect,
}: {
  id: string;
  item: string;
  inspect?: (id: string) => void;
}) {
  const { can, scope, label } = useScope();
  const voucher = useMutation({
    mutationFn: async () =>
      readAuthenticatedFile(
        getExpensesControllerVoucherUrl(item),
        (blob) => Promise.resolve(blob),
        undefined,
        (await scope.enter(id)).request,
      ),
    onSuccess: (blob) => {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = query.data?.voucherName ?? '支出凭证';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    },
  });
  useDrawerBusy(voucher.isPending);
  const query = useRead(id, ['expense', item], (r) =>
    expensesControllerGetById(item, r),
  );
  const history = useRead(id, ['expenseLog', item], (r) =>
    expensesControllerHistory(item, r),
  );
  const [openTask, setOpenTask] = useState<string>();
  if (query.error)
    return (
      <Notice
        error={query.error}
        busy={query.isFetching}
        retry={() => void query.refetch()}
      />
    );
  const e = query.data;
  if (!e) return <Notice message="读取应付中…" />;
  const open = balance(e);
  const recover = open < 0;
  const adjust = can(id, 'expense:adjust') && e.status !== 'VOID';
  const tasks: Task[] = [];
  if (
    e.status !== 'VOID' &&
    open !== 0 &&
    can(id, recover ? 'disbursement:correct' : 'disbursement:pay')
  )
    tasks.push({
      label: recover ? '登记追回' : '登记付款',
      icon: 'Outgo',
      render: (close) => <ExpensePayment id={id} expense={e} close={close} />,
    });
  if (
    adjust &&
    e.source === 'MANUAL' &&
    (!e.utilityContractId || !e.paidAmount)
  )
    tasks.push({
      label: '调整支出',
      icon: 'EditS',
      render: (close) => <Manual id={id} expense={e} done={close} />,
    });
  if (adjust)
    tasks.push({
      label: '作废应付',
      icon: 'Cancel',
      render: (close) => (
        <OperatingAction
          done={close}
          id={id}
          title="作废应付"
          confirm="确认作废该应付单？已有付款的单据请先核对冲正。"
          run={(_, r) => expensesControllerVoid(item, r)}
        />
      ),
    });
  tasks.push(
    {
      label: '付款流水',
      icon: 'Flow',
      render: () =>
        e.disbursements.length ? (
          e.disbursements.map((d) => <Paid key={d.id} id={id} row={d} />)
        ) : (
          <p>暂无付款流水</p>
        ),
    },
    {
      label: '变更记录',
      icon: 'History',
      render: () => (
        <>
          <OperationError error={history.error} />
          {history.data?.map((h) => (
            <p key={h.id}>
              {h.createdAt.slice(0, 10)} · {h.action} · {h.reason}
            </p>
          ))}
          {history.data?.length === 0 && <p>暂无变更记录</p>}
        </>
      ),
    },
  );
  const totalMeterContract =
    e.utilityContractId ??
    (e.billKind === 'UTILITY' ? e.masterLeaseId : undefined);
  if (totalMeterContract && openTask === '公寓总表')
    return (
      <UtilityMeter
        id={id}
        contract={totalMeterContract}
        inspect={inspect}
        month={e.utilityMonth ?? e.periodStart?.slice(0, 7)}
        close={() => setOpenTask(undefined)}
      />
    );
  const current = tasks.find((task) => task.label === openTask);
  const close = () => setOpenTask(undefined);
  const subject = (
    <>
      {label(id)} · {title(e)} · {e.payee && e.payee + ' · '}
      {money(e.totalAmount)} · 应付单 {e.id}
    </>
  );
  return (
    <>
      <h3>
        {title(e)} · {status[e.status]}
      </h3>
      {e.voucherName && (
        <Button
          appearance="link"
          disabled={voucher.isPending}
          onClick={() => voucher.mutate()}
        >
          下载{e.voucherName}
        </Button>
      )}
      <OperationError error={voucher.error} />
      <small>应付单 {e.id}</small>
      {e.adjustsExpenseId && inspect && (
        <Button appearance="link" onClick={() => inspect(e.adjustsExpenseId)}>
          查看原应付
        </Button>
      )}
      <p>
        到期 {e.dueDate.slice(0, 10)} ·{' '}
        {e.payee ?? e.masterLease?.apartment?.name} {e.note}
      </p>
      {e.items.map((i) => (
        <Flex align="center" justify="space-between" gap="sm" wrap key={i.id}>
          <span>
            {i.name} · {i.periodStart?.slice(0, 10)} 至{' '}
            {i.periodEnd?.slice(0, 10)}
          </span>
          <strong>{money(i.amount)}</strong>
        </Flex>
      ))}
      <p>
        应付 {money(e.totalAmount)} · 已付 {money(e.paidAmount)} · 抵扣{' '}
        {money(e.settlementOffsetAmount)}
      </p>
      {e.status !== 'VOID' && open !== 0 && (
        <strong>
          {recover ? '待追回' : '剩余应付'} {money(Math.abs(open))}
        </strong>
      )}
      {totalMeterContract && (
        <Button appearance="link" onClick={() => setOpenTask('公寓总表')}>
          回查公寓总表 · {e.utilityMonth}
        </Button>
      )}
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
