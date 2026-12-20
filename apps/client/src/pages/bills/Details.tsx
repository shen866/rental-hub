import { FormChoice, FormDate } from '../../components/ui/FormPanels';
import { TextInput } from '../../components/ui/Inputs';
import { Button } from '../../components/ui/Controls';
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  billsControllerStatement,
  billsControllerCopies,
  billsControllerRecordCopy,
  billsControllerGetById,
  billsControllerHistory,
  billsControllerRetryBilling,
  billsControllerCreateDifference,
  billsControllerWriteOff,
  billsControllerVoid,
  billsControllerRecordRefund,
  billsControllerRecoverStatement,
  paymentsControllerList,
  paymentsControllerListRefunds,
  paymentsControllerRefund,
  paymentsControllerReverse,
  leaseChargesControllerIncidental,
  type CreateBillDifferenceDto,
  type Payment,
} from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import { money } from '../../lib/money';
import {
  Action,
  Amount,
  Reason,
  read,
  receipt,
  useRead,
  today,
} from '../operations/forms';
import ActionError from '../../components/business/ActionError';
import Notice from '../../components/ui/Notice';
import MethodField, { methods } from './MethodField';

type Props = { id: string; item: string };
const statuses = {
  UNVERIFIED: '待复核',
  UNPAID: '未收',
  PARTIAL: '部分收款',
  PENDING: '待收',
  REFUND_PENDING: '待退',
  PAID: '已收',
  VOID: '已作废',
  WRITTEN_OFF: '已核销',
};

/** 按原交易核算可退金额。已退过的收款不再提供整笔冲正。 */
export function PaymentActions({ id, row }: { id: string; row: Payment }) {
  const { can } = useScope();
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
  return (
    <div className="stack">
      <small>
        流水 {row.id}
        {row.reversalOfId && ' · 原流水 ' + row.reversalOfId} {row.note}
      </small>
      <ActionError error={refunds.error} />
      {refunds.data?.map((f) => (
        <small key={f.id}>
          退款 {money(f.amount)} · {methods[f.method]} ·{' '}
          {f.refundedAt.slice(0, 10)} · {f.id}
        </small>
      ))}
      {can(id, 'payment:refund') &&
        refunds.data &&
        available > 0 &&
        !row.reversedAt &&
        !row.reversalOfId && (
          <>
            <details>
              <summary>原款退款</summary>
              <Action
                id={id}
                posting={['原款退款', row.id]}
                title="确认已退款"
                run={(f, r, key) =>
                  paymentsControllerRefund(row.id, receipt(f, key), r)
                }
              >
                <Amount label="实退金额" max={available} value={available} />
                <MethodField />
              </Action>
            </details>
            {!refunds.data.length && (
              <details>
                <summary>收款冲正</summary>
                <Action
                  id={id}
                  posting={['冲正收款', row.id, row.amount]}
                  title="确认冲正收款"
                  confirm={
                    '确认整笔冲正 ' +
                    money(row.amount) +
                    '？仅适用于收款登记错误。'
                  }
                  run={(f, r) =>
                    paymentsControllerReverse(
                      row.id,
                      { note: read(f, 'reason') },
                      r,
                    )
                  }
                >
                  <Reason />
                </Action>
              </details>
            )}
          </>
        )}
    </div>
  );
}
/** 从月报按原收款主键读取完整分摊，不以金额推断来源。 */
export function PaymentDetail({
  id,
  item,
  inspect,
}: {
  id: string;
  item: string;
  inspect: (item: string) => void;
}) {
  const query = useRead(id, ['payment', item], (r) =>
    paymentsControllerList({ paymentId: item }, r),
  );
  const row = query.data?.items[0];
  if (!row)
    return (
      <Notice
        message={query.isPending ? '正在读取…' : '原流水不可用'}
        error={query.error}
      />
    );
  return (
    <>
      <h3>
        {money(row.amount)} · {methods[row.method]}{' '}
        {row.reversedAt ? '已冲正' : ''}
      </h3>
      {row.allocations?.map((a) => (
        <Button variant="link" key={a.id} onClick={() => inspect(a.billId)}>
          {a.bill?.name} · 分摊 {money(a.amount)} ›
        </Button>
      ))}
      <PaymentActions id={id} row={row} />
    </>
  );
}
/** 调整生成差额单，分别展示原费用、差额、实退及办理轨迹。 */
export function BillDetail({
  id,
  item,
  inspect,
}: {
  id: string;
  item: string;
  inspect: (bill: string) => void;
}) {
  const { can } = useScope();
  const bill = useRead(id, ['bill', item], (r) =>
    billsControllerGetById(item, r),
  );
  const history = useRead(id, ['billLog', item], (r) =>
    billsControllerHistory(item, r),
  );
  const b = bill.data;
  if (!b) return <Notice message="读取费用中…" error={bill.error} />;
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
        <Button variant="link" onClick={() => inspect(b.originalBill.id)}>
          原单 {b.originalBill.ref}
        </Button>
      )}
      {b.adjustmentBills.map((x) => (
        <Button variant="link" key={x.id} onClick={() => inspect(x.id)}>
          差额单 {x.ref} · {money(x.totalAmount)}
        </Button>
      ))}
      {b.payments.map((p) => (
        <details key={p.id}>
          <summary>
            {p.reversedAt ? '已冲正' : '收付'} · {money(p.amount)} ·{' '}
            {methods[p.method]}
          </summary>
          <PaymentActions id={id} row={p} />
        </details>
      ))}
      {b.status === 'UNVERIFIED' && can(id, 'bill:manage') && (
        <Action
          id={id}
          title="重试计费"
          run={(_, r) => billsControllerRetryBilling(item, r)}
        />
      )}
      {b.status !== 'VOID' && (
        <>
          {can(id, 'bill:adjust') && (
            <details>
              <summary>调整费用</summary>
              <Action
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
                <div className="controlField">
                  调整方式
                  <FormChoice fieldTitle="调整方式" name="type">
                    <option value="SUPPLEMENT">补收</option>
                    <option value="REDUCTION">减免</option>
                    <option value="REFUND">退费</option>
                  </FormChoice>
                </div>
                <Amount />
                <Reason />
              </Action>
            </details>
          )}
          {b.refundAvailable > 0 && can(id, 'payment:refund') && (
            <details>
              <summary>登记退付</summary>
              <Action
                id={id}
                posting={['退付', item]}
                title="确认单据退付"
                run={(f, r, key) =>
                  billsControllerRecordRefund(item, receipt(f, key), r)
                }
              >
                <Amount value={b.refundAvailable} max={b.refundAvailable} />
                <MethodField />
              </Action>
            </details>
          )}
          {can(id, 'bill:write_off') && b.collectibleAmount > 0 && (
            <details>
              <summary>核销欠款</summary>
              <Action
                id={id}
                title="核销剩余欠款"
                confirm="确认将无法收回的余额转入核销损失？"
                run={(f, r) =>
                  billsControllerWriteOff(item, { note: read(f, 'reason') }, r)
                }
              >
                <Reason />
              </Action>
            </details>
          )}
          {can(id, 'bill:void') && (
            <details>
              <summary>作废费用</summary>
              <Action
                id={id}
                title="确认作废"
                confirm="确认作废本项费用？"
                run={(_, r) => billsControllerVoid(item, r)}
              />
            </details>
          )}
        </>
      )}
      <ActionError error={history.error} />
      {history.data?.map((a) => (
        <small key={a.id}>
          {a.createdAt.slice(0, 10)} · {a.action} · {a.reason}
        </small>
      ))}
    </>
  );
}
/** 只复制已展示的账单文本，系统剪贴板写入成功后才记一次分享。 */
export function Statement({ id, item }: Props) {
  const { scope, can } = useScope();
  const [fee, select] = useState('');
  const query = useRead(id, ['statement', item], (r) =>
    billsControllerStatement(item, r),
  );
  const copies = useRead(id, ['copies', item], (r) =>
    billsControllerCopies(item, r),
  );
  const b = query.data;
  const copy = useMutation({
    mutationFn: async () => {
      const text = [
        b.ref + ' · ' + b.billingMonth,
        '交租日 ' + b.dueDate.slice(0, 10),
        ...b.fees
          .filter((t) => t.status !== 'VOID')
          .map(
            (t) =>
              t.name +
              ' ' +
              (t.totalAmount == null ? '待确认' : money(t.totalAmount)),
          ),
        '已收 ' +
          money(b.paidAmount) +
          ' · 待收 ' +
          money(b.collectibleAmount) +
          ' · 待退 ' +
          money(b.refundAmount),
      ].join('\n');
      await navigator.clipboard.writeText(text);
      await billsControllerRecordCopy(item, (await scope.enter(id)).request);
      await copies.refetch();
    },
  });
  if (fee)
    return (
      <>
        <Button variant="link" onClick={() => select('')}>
          返回账单
        </Button>
        <BillDetail key={fee} id={id} item={fee} inspect={select} />
      </>
    );
  if (!b) return <Notice message="读取账单中…" error={query.error} />;
  return (
    <>
      <h3>
        {b.ref} · {b.billingMonth}
      </h3>
      <p>
        应收 {money(b.totalAmount)} · 已收 {money(b.paidAmount)} · 待退{' '}
        {money(b.refundAmount)}
      </p>
      {b.fees.map((f) => (
        <Button variant="option" key={f.id} onClick={() => select(f.id)}>
          {f.name} · {statuses[f.status]} ·{' '}
          {f.totalAmount == null ? '待确认' : money(f.totalAmount)} ›
        </Button>
      ))}
      {b.recoverableAmount > 0 && can(id, 'payment:collect') && (
        <Action
          id={id}
          posting={['追缴', item]}
          title="登记追缴"
          run={(f, r, key) =>
            billsControllerRecoverStatement(item, receipt(f, key), r)
          }
        >
          <Amount value={b.recoverableAmount} max={b.recoverableAmount} />
          <MethodField />
        </Action>
      )}
      <Button
        variant="link"
        disabled={copy.isPending}
        onClick={() => copy.mutate()}
      >
        复制账单分享
      </Button>
      {copy.isSuccess && (
        <small role="status">已复制，请核对接收人后发送</small>
      )}
      {copy.isError && (
        <small role="alert">复制或记录失败，请检查剪贴板权限并核对记录。</small>
      )}
      <ActionError error={copies.error} />
      <details>
        <summary>分享记录 · {copies.data?.length ?? 0}</summary>
        {copies.data?.map((c) => (
          <p key={c.id}>
            {new Date(c.createdAt).toLocaleString('zh-CN')} · 已复制
          </p>
        ))}
        <small>仅记录复制操作，不代表已送达。</small>
      </details>
    </>
  );
}
export function Incidental({ id, item }: Props) {
  return (
    <Action
      id={id}
      posting={['临时收费', item]}
      title="确认临时收费已收款"
      run={(f, r, key) =>
        leaseChargesControllerIncidental(
          item,
          {
            ...receipt(f, key),
            name: read(f, 'name'),
            date: read(f, 'date'),
            note: read(f, 'note') || undefined,
          },
          r,
        )
      }
    >
      <label>
        收费事项
        <TextInput name="name" required maxLength={50} />
      </label>
      <div className="controlField">
        业务日期
        <FormDate
          fieldTitle="业务日期"
          type="date"
          name="date"
          required
          defaultValue={today()}
        />
      </div>
      <Amount />
      <MethodField />
      <label>
        备注
        <TextInput name="note" />
      </label>
    </Action>
  );
}
