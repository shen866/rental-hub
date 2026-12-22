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
  ActionGrid,
  Tag,
  type Action,
  Button,
  Drawer,
  Info,
  Note,
} from '../../components/ui';
import { money } from '../../lib/money';
import { useRead } from '../../lib/operations';
import { BillDetail } from './BillDetail';
import { statuses } from './billStatuses';
import { InvoiceDetails } from './InvoiceDetails';
import { InvoiceSummary } from './InvoiceSummary';

/** 只有剪贴板写入成功才登记复制，不推断送达状态。 */
export function Statement({
  row,

  collect,
  close,
}: {
  row: Pick<
    StatementRowDto,
    'id' | 'apartmentId' | 'roomNo' | 'tenantName' | 'apartmentName'
  >;

  collect?: () => void;
  close: () => void;
}) {
  const { scope, can, label } = useScope();
  const { apartmentId: id, id: item } = row;
  const [operation, set] = useState('');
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
      await navigator.clipboard.writeText(value);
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
      <Drawer busy={copy.isPending} title="账单详情" grouped onClose={close}>
        <Notice message="读取账单中…" error={query.error} />
      </Drawer>
    );
  const actions: Action[] = [];
  function add(
    label: string,
    icon: Action['icon'],
    onClick = () => set(label),
  ) {
    actions.push({ id: label, label, icon, onClick });
  }
  if (b.collectibleAmount > 0) {
    if (collect && can(id, 'payment:collect'))
      add('登记收款', 'Charge', () => collect());
    if (can(id, 'bill:write_off')) add('核销尾款', 'Receipt');

    if (can(id, 'bill:void')) add('作废费用', 'Cancel');
  }
  if (b.recoverableAmount > 0 && can(id, 'bill:write_off'))
    add('恢复账单', 'Reset');
  if (b.paidAmount > 0 && can(id, 'payment:refund')) add('账单退款', 'Outgo');
  if (b.collectibleAmount > 0 && can(id, 'bill:adjust'))
    add('调整费用', 'EditS');
  add('费用详情', 'File');
  add('复制账单', 'File', () => {
    copy.reset();
    set('复制账单');
  });
  if (copies.data?.length || copies.error) add('复制记录', 'History');
  add('变更记录', 'History');
  const start =
    b.fees.find((f) => f.periodStart)?.periodStart?.slice(0, 10) ?? b.dueDate;
  const fees = b.fees.filter(
    (f) =>
      operation === '变更记录' ||
      operation === '费用详情' ||
      (f.status !== 'VOID' &&
        (operation !== '恢复账单' || f.status === 'WRITTEN_OFF') &&
        (operation !== '核销尾款' ||
          f.status === 'UNPAID' ||
          f.status === 'PARTIAL') &&
        (operation !== '账单退款' || f.paidAmount > 0)),
  );
  if (operation === '复制账单' || operation === '复制记录')
    return (
      <Drawer
        title={operation}
        busy={copy.isPending}
        onBack={() => set('')}
        onClose={close}
      >
        <h3>
          {label(id, row.apartmentName)} · {row.roomNo ?? b.ref} ·{' '}
          {row.tenantName}
        </h3>
        {operation === '复制账单' ? (
          <>
            <Info label="待收">{money(b.collectibleAmount)}</Info>
            {copy.error && <Notice error={copy.error} />}
            <div className="tw:grid tw:gap-sm">
              <Note>
                {copy.isSuccess
                  ? '已复制，请自行转发给租客'
                  : '复制账单后请自行转发，复制记录不代表送达。'}
              </Note>
              <Button
                disabled={copy.isPending}
                onClick={() =>
                  copy.mutate(
                    [
                      label(id, row.apartmentName) +
                        ' · ' +
                        (row.roomNo ?? b.ref) +
                        ' 账单',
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
                    ].join('\n'),
                  )
                }
              >
                复制账单
              </Button>
            </div>
          </>
        ) : (
          <>
            {copies.error ? (
              <Notice error={copies.error} />
            ) : (
              copies.data?.map((c) => (
                <Info key={c.id} label="复制记录">
                  {new Date(c.createdAt).toLocaleString('zh-CN', {
                    timeZone: 'Asia/Shanghai',
                  })}
                </Info>
              ))
            )}
          </>
        )}
      </Drawer>
    );
  if (operation)
    return (
      <Drawer
        busy={copy.isPending}
        title={operation}
        onClose={close}
        onBack={() => {
          if (fee) select('');
          else set('');
        }}
      >
        {fee ? (
          <BillDetail
            key={fee}
            id={id}
            item={fee}
            inspect={select}
            operation={operation === '费用详情' ? undefined : operation}
            done={() => {
              select('');
              set('');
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
        period={Number(start.slice(5, 7)) + ' 月账单'}
        title={label(id, row.apartmentName) + ' · ' + (row.roomNo ?? b.ref)}
        tenant={row.tenantName}
        tag={
          <Tag tone={copies.data?.length ? 'success' : 'neutral'}>
            {copies.data?.length ? '已复制' : '未复制'}
          </Tag>
        }
        due={money(b.collectibleAmount)}
        total={money(b.totalAmount)}
        paid={money(b.paidAmount)}
      />
      <div>
        <Info label="计费起始日">{start}</Info>
        {b.fees
          .filter((f) => f.status !== 'VOID')
          .map((f) => (
            <Info key={f.id} label={f.name}>
              {f.totalAmount == null ? '待确认' : money(f.totalAmount)}
            </Info>
          ))}
      </div>
      <ActionGrid items={actions} />
    </Drawer>
  );
}
