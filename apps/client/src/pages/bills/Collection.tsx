import { paymentMethod } from '../../components/business/payment';
import type { PaymentMethod, StatementRowDto } from '@rental-hub/api-client';
import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useScope } from '../../auth/useScope';
import {
  PaymentMethodField,
  SummaryActions,
  methods,
  OperationError,
} from '../../components/business';
import {
  DrawerFooter,
  Button,
  FieldStack,
  FormStack,
  Tag,
  TextInput,
  useDrawerBusy,
  useSuccess,
} from '@rental-hub/ui';
import { money } from '../../lib/money';
import { InvoiceDetails } from './InvoiceDetails';
import { CollectionPreview } from './CollectionPreview';
import { InvoiceSummary } from './InvoiceSummary';

/** 优先核销选中整单，提交期间锁定金额及收款方式。 */
export default function Collection({
  row,
  priorities,
  done,
}: {
  row: Omit<StatementRowDto, 'status'>;
  priorities?: Pick<StatementRowDto, 'id' | 'ref' | 'collectibleAmount'>[];
  done?: () => void;
}) {
  const { scope, refresh, label, can } = useScope();
  const success = useSuccess();
  const initial = priorities?.length
    ? priorities.reduce(
        (sum, v) => sum + Math.round(v.collectibleAmount * 100),
        0,
      ) / 100
    : row.collectibleAmount;
  const [amountText, setAmount] = useState(
    priorities?.length === 0 ? '' : String(initial),
  );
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
        statementId: priorities ? (priorities[0]?.id ?? null) : row.id,
        additionalStatementIds:
          priorities && priorities.length > 1
            ? priorities.slice(1).map((s) => s.id)
            : undefined,
        amount,
        method,
        requestId,
      });
    },
    onSuccess: (_, { amount, method }) => {
      success('已登记收款 ' + money(amount) + ' · ' + methods[method]);
      (done ?? refresh)();
    },
  });
  useDrawerBusy(payment.isPending);
  /** 首次提交生成请求号，结果未知时只能转入原交易核对。 */
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!payment.isIdle) return;
    const form = new FormData(event.currentTarget);
    payment.mutate({
      amount: Number(form.get('amount')),
      method: paymentMethod(form),
      requestId: crypto.randomUUID(),
    });
  }
  return (
    <FormStack step onSubmit={submit}>
      {priorities && priorities.length !== 1 ? (
        <div>
          <h3>
            {label(row.apartmentId, row.apartmentName)} · {row.roomNo} ·{' '}
            {row.tenantName}
          </h3>
          {priorities.length ? (
            <>
              <p>优先分摊顺序 · 合计 {money(initial)}</p>
              {priorities.map((s, i) => (
                <p key={s.id}>
                  {i + 1}. {s.ref} · {money(s.collectibleAmount)}
                </p>
              ))}
            </>
          ) : (
            <p>不指定优先账单，按账期分摊，余款留作本租约预付。</p>
          )}
        </div>
      ) : (
        <InvoiceSummary
          compact={
            row.paidAmount === 0 && row.collectibleAmount === row.totalAmount
          }
          title={
            label(row.apartmentId, row.apartmentName) +
            ' · ' +
            (row.roomNo ?? row.ref)
          }
          tenant={row.tenantName}
          period={'应收日 ' + row.dueDate.slice(0, 10)}
          tag={
            <Tag tone="neutral">{row.paidAmount > 0 ? '部分收款' : '未收'}</Tag>
          }
          due={money(row.collectibleAmount)}
          total={money(row.totalAmount)}
          paid={money(row.paidAmount)}
          actions={
            payment.isIdle &&
            can(row.apartmentId, 'bill:view') && (
              <SummaryActions
                name="账单"
                view={
                  <InvoiceDetails
                    apartmentId={row.apartmentId}
                    item={row.id}
                    tenant={row.tenantName}
                  />
                }
              />
            )
          }
        />
      )}
      <FieldStack disabled={!payment.isIdle}>
        <TextInput
          decimal
          label="本次收款"
          name="amount"
          required
          min="0.01"
          value={amountText}
          onChange={(e) => setAmount(e.target.value)}
        />
        {(priorities?.length === 0 ||
          (priorities?.length ?? 1) > 1 ||
          Number(amountText) !== initial) && (
          <CollectionPreview
            apartmentId={row.apartmentId}
            leaseId={row.leaseId}
            selected={priorities ?? [row]}
            amount={Number(amountText)}
          />
        )}
        <PaymentMethodField
          label="收款方式"
          options={['BANK_TRANSFER', 'WECHAT', 'ALIPAY', 'CASH']}
          defaultValue="BANK_TRANSFER"
        />
        <DrawerFooter>
          <Button type="submit">确认收款</Button>
        </DrawerFooter>
      </FieldStack>
      <OperationError error={payment.error} requireRefresh />
    </FormStack>
  );
}
