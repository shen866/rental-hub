import { RecoverStatement } from './RecoverStatement';
import {
  operationTitles,
  type StatementOperation,
} from './statementOperations';
import {
  type BillStatementDto,
  type StatementRowDto,
  billsControllerStatement,
} from '@rental-hub/api-client';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useScope } from '../../auth/useScope';
import { Notice, SummaryActions } from '../../components/business';
import {
  DrawerFooter,
  TextInput,
  ActionGrid,
  type Action,
  Button,
  Drawer,
  Info,
  Note,
  LoadingState,
} from '@rental-hub/ui';
import { monthLabel } from '../../lib/today';
import { money } from '../../lib/money';
import { useRead } from '../../auth/useRead';
import { BillDetail } from './BillDetail';
import { statuses } from './billStatuses';
import { InvoiceDetails } from './InvoiceDetails';
import { StatementFee } from './StatementFee';
import { InvoiceSummary } from './InvoiceSummary';

export function Statement({
  row,
  view = 'detail',
  collect,
  close,
}: {
  row: Pick<
    StatementRowDto,
    'id' | 'apartmentId' | 'roomNo' | 'tenantName' | 'apartmentName'
  >;
  view?: 'detail' | 'share';
  collect?: (statement: BillStatementDto) => void;
  close: () => void;
}) {
  const { can, label } = useScope();
  const { apartmentId: id, id: item } = row;
  const [task, set] = useState<StatementOperation>();
  const sharing = view === 'share';
  const operation = sharing ? 'copy' : task;
  const [note, setNote] = useState('');
  const [fee, select] = useState('');
  const query = useRead(id, ['statement', item], (r) =>
    billsControllerStatement(item, r),
  );
  const b = query.data;
  const copy = useMutation({
    mutationFn: async (value: string) => {
      try {
        await navigator.clipboard.writeText(value);
      } catch {
        throw Error('复制失败，请允许浏览器访问剪贴板后重试');
      }
    },
  });
  if (!b)
    return (
      <Drawer
        size="large"
        busy={copy.isPending}
        title={sharing ? '分享账单' : '账单详情'}
        grouped
        onClose={close}
      >
        {query.error ? (
          <Notice error={query.error} />
        ) : (
          <LoadingState>读取账单中…</LoadingState>
        )}
      </Drawer>
    );
  const actions: Action[] = [];
  function add(
    task: StatementOperation,
    icon: Action['icon'],
    onClick = () => set(task),
  ) {
    actions.push({
      id: task,
      label: operationTitles[task],
      icon,
      primary: task === 'collect',
      danger: task === 'refund',
      onClick,
    });
  }
  if (b.collectibleAmount > 0) {
    if (collect && can(id, 'payment:collect'))
      add('collect', 'Charge', () => collect(b));
  }
  const canRecover = b.recoverableAmount > 0 && can(id, 'payment:collect');
  if (canRecover) add('recover', 'Charge');
  if (b.recoverableAmount > 0 && can(id, 'bill:write_off'))
    add('restore', 'Reset');
  if (b.paidAmount > 0 && can(id, 'payment:refund')) add('refund', 'Outgo');
  add('copy', 'File', () => {
    copy.reset();
    set('copy');
  });
  const start =
    b.fees.find((f) => f.periodStart)?.periodStart?.slice(0, 10) ?? b.dueDate;
  const fees = b.fees.filter(
    (f) =>
      f.status !== 'VOID' &&
      (operation !== 'restore' || f.status === 'WRITTEN_OFF') &&
      (operation !== 'refund' || f.paidAmount > 0),
  );
  if (operation === 'copy')
    return (
      <Drawer
        size="large"
        title={sharing ? '分享账单' : operationTitles[operation]}
        busy={copy.isPending}
        onBack={sharing ? undefined : () => set(undefined)}
        onClose={close}
      >
        <h3>
          {label(id, row.apartmentName)} · {row.roomNo ?? b.ref} ·{' '}
          {row.tenantName}
        </h3>
        <Info label="待收">{money(b.collectibleAmount)}</Info>
        <TextInput
          label="账单备注"
          name="note"
          value={note}
          disabled={copy.isPending}
          onChange={(e) => {
            setNote(e.target.value);
            copy.reset();
          }}
        />
        {copy.error && (
          <p role="alert" className="tw:text-error-fg">
            {copy.error.message}
          </p>
        )}
        <Note>
          {copy.isSuccess
            ? '已复制，请自行转发给租客'
            : '复制账单后请自行转发给租客。'}
        </Note>
        <DrawerFooter>
          <Button
            disabled={copy.isPending}
            onClick={() =>
              copy.mutate(
                [
                  label(id, row.apartmentName) +
                    ' · ' +
                    (row.roomNo ?? b.ref) +
                    ' 账单',
                  monthLabel(start.slice(0, 7)) + '账单',
                  '到期日 ' + b.dueDate.slice(0, 10),
                  ...b.fees
                    .filter((f) => f.status !== 'VOID')
                    .map(
                      (f) =>
                        f.name +
                        ' ' +
                        (f.totalAmount == null
                          ? '待确认'
                          : money(f.totalAmount)),
                    ),
                  '已收 ' +
                    money(b.paidAmount) +
                    ' · 待收 ' +
                    money(b.collectibleAmount),
                  ...(note.trim() ? ['备注：' + note.trim()] : []),
                ].join('\n'),
              )
            }
          >
            复制账单
          </Button>
        </DrawerFooter>
      </Drawer>
    );
  if (operation === 'recover')
    return (
      <Drawer
        size="large"
        title={operationTitles.recover}
        onBack={() => set(undefined)}
        onClose={close}
      >
        <h3>
          {label(id, row.apartmentName)} · {row.roomNo ?? b.ref} ·{' '}
          {row.tenantName}
        </h3>
        {canRecover ? (
          <RecoverStatement
            apartmentId={id}
            statementId={item}
            remaining={b.recoverableAmount}
            done={() => set(undefined)}
          />
        ) : (
          <Note>当前账单已不可追缴，请返回核对。</Note>
        )}
      </Drawer>
    );
  if (operation || fee)
    return (
      <Drawer
        size="large"
        busy={copy.isPending}
        title={operation ? operationTitles[operation] : '单项费用'}
        onClose={close}
        onBack={() => {
          if (fee) select('');
          else set(undefined);
        }}
      >
        {fee ? (
          <BillDetail
            key={fee}
            id={id}
            item={fee}
            inspect={select}
            operation={operation}
            done={() => {
              select('');
              set(undefined);
            }}
          />
        ) : (
          fees.map((f) => (
            <Button key={f.id} appearance="option" onClick={() => select(f.id)}>
              {f.name} · {statuses[f.status]} ·{' '}
              {f.totalAmount == null ? '待确认' : money(f.totalAmount)} ›
            </Button>
          ))
        )}
      </Drawer>
    );
  return (
    <Drawer
      size="large"
      busy={copy.isPending}
      title="账单详情"
      grouped
      onClose={close}
    >
      <InvoiceSummary
        actions={
          <SummaryActions
            name="账单"
            view={
              <InvoiceDetails
                apartmentId={id}
                item={item}
                tenant={row.tenantName}
              />
            }
          />
        }
        period={monthLabel(start.slice(0, 7)) + '账单'}
        title={label(id, row.apartmentName) + ' · ' + (row.roomNo ?? b.ref)}
        tenant={row.tenantName}
        due={money(b.collectibleAmount)}
        total={money(b.totalAmount)}
        paid={money(b.paidAmount)}
      />
      <div>
        {b.recoverableAmount > 0 && (
          <Info label="可追缴">{money(b.recoverableAmount)}</Info>
        )}
        <Info label="计费起始日">{start}</Info>
        {b.fees.map((f) => (
          <StatementFee key={f.id} fee={f} onOpen={() => select(f.id)} />
        ))}
      </div>
      <ActionGrid items={actions} />
    </Drawer>
  );
}
