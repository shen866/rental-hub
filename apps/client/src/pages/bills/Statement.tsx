import {
  operationTitles,
  type StatementOperation,
} from './statementOperations';
import type { StatementRowDto } from '@rental-hub/api-client';
import {
  billsControllerCopies,
  billsControllerRecordCopy,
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
  Tag,
  type Action,
  Button,
  Drawer,
  Info,
  Note,
} from '../../components/ui';
import { monthLabel } from '../../lib/today';
import { money } from '../../lib/money';
import { useRead } from '../../auth/useRead';
import { BillDetail } from './BillDetail';
import { statuses } from './billStatuses';
import { InvoiceDetails } from './InvoiceDetails';
import { StatementFee } from './StatementFee';
import { InvoiceSummary } from './InvoiceSummary';

/** 只有剪贴板写入成功才登记复制，不推断送达状态。 */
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
  collect?: () => void;
  close: () => void;
}) {
  const { scope, can, label } = useScope();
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
  const copies = useRead(id, ['copies', item], (r) =>
    billsControllerCopies(item, r),
  );
  const copy = useMutation({
    mutationFn: async (value: string) => {
      try {
        await navigator.clipboard.writeText(value);
      } catch {
        throw Error('复制失败，请允许浏览器访问剪贴板后重试');
      }
      try {
        await billsControllerRecordCopy(item, (await scope.enter(id)).request);
      } catch {
        throw Error('已复制，但复制记录未确认，请刷新核对');
      }
    },
    onSuccess: () => copies.refetch(),
  });
  if (!b)
    return (
      <Drawer
        busy={copy.isPending}
        title={sharing ? '分享账单' : '账单详情'}
        grouped
        onClose={close}
      >
        <Notice
          message={query.error ? undefined : '读取账单中…'}
          error={query.error}
        />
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
      onClick,
    });
  }
  if (b.collectibleAmount > 0) {
    if (collect && can(id, 'payment:collect'))
      add('collect', 'Charge', () => collect());
  }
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
        {copy.error && <Notice message={copy.error.message} />}
        <Note>
          {copy.isSuccess
            ? '已复制，请自行转发给租客'
            : '复制账单后请自行转发，复制记录不代表送达。'}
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
  if (operation || fee)
    return (
      <Drawer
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
    <Drawer busy={copy.isPending} title="账单详情" grouped onClose={close}>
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
        tag={
          copies.data && (
            <Tag tone={copies.data?.length ? 'success' : 'neutral'}>
              {copies.data?.length ? '已复制' : '未复制'}
            </Tag>
          )
        }
        due={money(b.collectibleAmount)}
        total={money(b.totalAmount)}
        paid={money(b.paidAmount)}
      />
      <div>
        <Info label="计费起始日">{start}</Info>
        {b.fees.map((f) => (
          <StatementFee key={f.id} fee={f} onOpen={() => select(f.id)} />
        ))}
      </div>
      <ActionGrid items={actions} />
    </Drawer>
  );
}
