import { AmountInput } from '../../components/ui/Inputs';
import { Button } from '../../components/ui/Controls';
import { type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { StatementRowDto, PaymentMethod } from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import ActionError from '../../components/business/ActionError';
import { money } from '../../lib/money';
import MethodField from './MethodField';

/** 优先核销选中整单，提交期间锁定金额及收款方式。 */
export default function Collection({ row }: { row: StatementRowDto }) {
  const { scope, refresh, label } = useScope();
  const payment = useMutation({
    mutationFn: async ({
      amount,
      method,
      requestId,
    }: {
      amount: number;
      method: PaymentMethod;
      requestId: string;
    }) => {
      const target = await scope.enter(row.apartmentId);
      return target.cash.collect({
        leaseId: row.leaseId,
        statementId: row.id,
        amount,
        method,
        requestId,
      });
    },
  });
  /** 首次提交生成请求号，结果未知时只能转入原交易核对。 */
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!payment.isIdle) return;
    const form = new FormData(event.currentTarget);
    payment.mutate({
      amount: Number(form.get('amount')),
      method: form.get('method') as PaymentMethod,
      requestId: crypto.randomUUID(),
    });
  }
  if (payment.isSuccess)
    return (
      <div role="status">
        已登记收款 {money(payment.variables.amount)}
        <Button variant="link" onClick={refresh}>
          完成
        </Button>
      </div>
    );
  return (
    <form onSubmit={submit} className="stack">
      <strong>
        {label(row.apartmentId, row.apartmentName)} · {row.roomNo} ·{' '}
        {row.tenantName}
      </strong>
      <p>
        {row.ref} · 待收 {money(row.collectibleAmount)}
      </p>
      <fieldset disabled={!payment.isIdle} className="stack">
        <label>
          实收金额（元）
          <AmountInput
            name="amount"
            type="number"
            required
            min="0.01"
            step="0.01"
            max={row.collectibleAmount}
            defaultValue={row.collectibleAmount}
          />
        </label>
        <MethodField />
        <small>
          请确认已经收到款项。优先核销本单，若余额变化，余款将按账期分摊或转预收。
        </small>
        <Button type="submit">确认登记收款</Button>
      </fieldset>
      <ActionError error={payment.error} />
    </form>
  );
}
