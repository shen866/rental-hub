import { SharedCopy } from './SharedCopy';
import { ReferenceNumber } from '../../components/business/ReferenceNumber';
import { ExpenseHistory } from './ExpenseHistory';
import { ExpensePayment } from './ExpensePayment';
import { UtilityMeter } from './UtilityMeter';
import {
  expensesControllerGetById,
  getExpensesControllerVoucherUrl,
  readAuthenticatedFile,
} from '@rental-hub/api-client';
import { useMutation } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useScope } from '../../auth/useScope';
import { DetailSummary, Notice } from '../../components/business';
import {
  ActionGrid,
  type Action,
  Button,
  Drawer,
  Card,
  Info,
  Tag,
  useDrawerBusy,
  Empty,
  LoadingState,
} from '@rental-hub/ui';
import { today } from '../../lib/today';
import { money } from '../../lib/money';
import { useRead } from '../../auth/useRead';
import {
  balance,
  expenseDeadline,
  status,
  statusTone,
  title,
} from './expenseSummary';
import { Manual } from './Manual';
import { Paid } from './Paid';

import { VoidExpense } from './VoidExpense';

type TaskId =
  'recover' | 'pay' | 'meter' | 'adjust' | 'void' | 'payments' | 'history';
type Task = Pick<Action, 'icon' | 'label'> & {
  id: TaskId;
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

  const [openTask, setOpenTask] = useState<TaskId>();
  if (query.error)
    return (
      <Notice
        error={query.error}
        busy={query.isFetching}
        retry={() => void query.refetch()}
      />
    );
  const e = query.data;
  if (!e) return <LoadingState>读取应付中…</LoadingState>;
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
      id: recover ? 'recover' : 'pay',
      label: recover ? '登记追回' : '登记付款',
      icon: 'Outgo',
      render: (close) => <ExpensePayment id={id} expense={e} close={close} />,
    });
  if (
    adjust &&
    e.source === 'MANUAL' &&
    !e.fromWorkOrder &&
    (!e.utilityContractId || !e.paidAmount)
  )
    tasks.push({
      id: 'adjust',
      label: '调整支出',
      icon: 'EditS',
      render: (close) => <Manual id={id} expense={e} done={close} />,
    });
  tasks.push(
    {
      id: 'payments',
      label: '付款流水',
      icon: 'Flow',
      render: () =>
        e.disbursements.length ? (
          e.disbursements.map((d) => <Paid key={d.id} id={id} row={d} />)
        ) : (
          <Empty>暂无付款流水</Empty>
        ),
    },
    {
      id: 'history',
      label: '变更记录',
      icon: 'History',
      render: () => <ExpenseHistory id={id} item={item} />,
    },
  );
  if (adjust)
    tasks.push({
      id: 'void',
      label: '作废应付',
      icon: 'Cancel',
      render: (close) => <VoidExpense id={id} close={close} item={item} />,
    });
  const totalMeterContract =
    e.utilityContractId ??
    (e.billKind === 'UTILITY' ? e.masterLeaseId : undefined);
  if (totalMeterContract && openTask === 'meter')
    return (
      <UtilityMeter
        id={id}
        contract={totalMeterContract}
        inspect={inspect}
        month={e.utilityMonth ?? e.periodStart?.slice(0, 7)}
        close={() => setOpenTask(undefined)}
      />
    );
  const current = tasks.find((task) => task.id === openTask);
  const close = () => setOpenTask(undefined);
  const subject = (
    <>
      {label(id)} · {title(e)} · {e.payee && e.payee + ' · '}
      {money(e.totalAmount)} · {expenseDeadline(e, today())}
    </>
  );
  return (
    <>
      <DetailSummary
        kind="fin"
        icon="Outgo"
        title={title(e)}
        tag={<Tag tone={statusTone[e.status]}>{status[e.status]}</Tag>}
        description={label(id) + ' · ' + expenseDeadline(e, today())}
      >
        {e.status !== 'VOID' && open !== 0 && (
          <div className="tw:mt-lg">
            <small>{recover ? '待追回' : '剩余应付'}</small>
            <div className="tw:text-amount tw:font-semibold tw:tabular-nums">
              {money(Math.abs(open))}
            </div>
          </div>
        )}
        <div className="tw:flex tw:justify-between tw:flex-wrap tw:gap-sm tw:mt-md tw:tabular-nums">
          <span>应付 {money(e.totalAmount)}</span>
          <span>已付 {money(e.paidAmount)}</span>
          <span>抵扣 {money(e.settlementOffsetAmount)}</span>
        </div>
      </DetailSummary>
      <Card className="tw:mt-card-gap tw:wrap-anywhere" flush>
        {(e.payee || e.masterLease?.landlord?.name) && (
          <Info label="收款方">{e.payee || e.masterLease?.landlord?.name}</Info>
        )}
        {e.items.map((i) => (
          <Info key={i.id} label={i.name}>
            {money(i.amount)}
            {i.periodStart && i.periodEnd && (
              <small className="tw:block tw:tabular-nums">
                {i.periodStart.slice(0, 10)} 至 {i.periodEnd.slice(0, 10)}
              </small>
            )}
          </Info>
        ))}
        {e.note && <Info label="备注">{e.note}</Info>}
        <ReferenceNumber label="应付单编号" value={e.id} />
      </Card>
      {can(id, 'expense:manage') && <SharedCopy id={id} item={item} manage />}
      {e.voucherName && (
        <Button
          appearance="link"
          disabled={voucher.isPending}
          onClick={() => voucher.mutate()}
        >
          下载{e.voucherName}
        </Button>
      )}
      {voucher.error && <Notice error={voucher.error} />}

      {e.adjustsExpenseId && inspect && (
        <Button appearance="link" onClick={() => inspect(e.adjustsExpenseId)}>
          查看原应付
        </Button>
      )}
      {totalMeterContract && (
        <Button appearance="link" onClick={() => setOpenTask('meter')}>
          回查公寓总表 · {e.utilityMonth}
        </Button>
      )}
      <ActionGrid
        items={tasks.map(({ id: taskId, icon, label }) => ({
          id: taskId,
          danger: taskId === 'void',
          primary: taskId === 'pay' || taskId === 'recover',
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
