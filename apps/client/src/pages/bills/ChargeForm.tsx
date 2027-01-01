import {
  leaseChargesControllerIncidental,
  type LeaseDetailResponseDto,
  type PaymentMethod,
} from '@rental-hub/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useScope } from '../../auth/useScope';
import { OperationError, PaymentMethodField } from '../../components/business';
import {
  Button,
  Card,
  FormStack,
  TextInput,
  useDrawerBusy,
  useSuccess,
} from '@rental-hub/ui';
import { money } from '../../lib/money';
import { ChargeFields } from './ChargeFields';

export type Props = {
  apartmentId: string;
  change?: () => void;
  lease: LeaseDetailResponseDto;
  day: string;
  done: () => void;
};

/** 同一张表单沿用请求号，默认仅出账，实收需明确选择收款方式。 */
export function ChargeForm({
  apartmentId,
  lease,
  day,
  done,
  change,
  fees,
  summary,
}: Props & {
  fees: { name: string; unit: string; rate: string }[];
  summary: { totalDueAmount: number };
}) {
  const { scope, label, can } = useScope();
  const canCollect = can(apartmentId, 'payment:collect');
  const [collect, setCollect] = useState(false);
  const [method, setMethod] = useState<PaymentMethod>();
  const received = canCollect && collect;
  const client = useQueryClient();
  const [requestId] = useState(() => crypto.randomUUID());
  const options = [...fees, { name: '自定义', unit: '次', rate: '' }];
  const [index, select] = useState(0);
  const [name, rename] = useState(fees[0]?.name ?? '');
  const [rate, update] = useState(fees[0]?.rate ?? '');
  const [quantity, count] = useState('1');
  const unit = options[index]?.unit ?? '次';
  const product =
    Math.round(Number(rate) * 100) * Math.round(Number(quantity) * 100);
  const amount = Math.round(product / 100) / 100;
  const balance = Number(
    (summary.totalDueAmount + (received ? 0 : amount)).toFixed(2),
  );
  const amountError =
    Number(rate) > 0 &&
    Number(quantity) > 0 &&
    (!Number.isSafeInteger(product) || amount <= 0);
  const valid =
    (!received || !!method) &&
    !!name.trim() &&
    Number(rate) > 0 &&
    Number(quantity) > 0 &&
    !amountError;
  const success = useSuccess();
  const save = useMutation({
    mutationFn: async () =>
      leaseChargesControllerIncidental(
        lease.id,
        {
          deferred: !received,
          method: received ? method : undefined,
          requestId,
          amount,
          name: name.trim(),
          date: day,
          note: rate + ' 元 × ' + quantity + unit,
        },
        (await scope.enter(apartmentId)).request,
      ),

    onSuccess: ({ data }) => {
      success(
        (received ? '临时收费已收清 · ' : '临时收费已加入待收账单 · ') +
          money(data.totalAmount ?? amount),
      );
      done();
      void client.invalidateQueries({ queryKey: scope.queryKey });
    },
  });
  useDrawerBusy(save.isPending);
  return (
    <FormStack
      step
      className="tw:grid tw:gap-md"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && !save.isPending) save.mutate();
      }}
    >
      <Card
        flush
        className="tw:grid tw:grid-cols-[minmax(0,1fr)_auto] tw:items-center tw:gap-x-sm"
      >
        <h3 className="tw:pt-md tw:wrap-anywhere">
          {label(apartmentId)} · {lease.room.roomNo} ·{' '}
          {lease.tenant.name ?? '未登记姓名'}
        </h3>
        {change && (
          <Button
            className="tw:col-start-2 tw:row-[1/4]"
            type="button"
            appearance="link"
            disabled={save.isPending}
            onClick={change}
          >
            更换租约
          </Button>
        )}
        <p className="tw:col-start-1">
          {lease.startDate.slice(0, 10)} 至{' '}
          {lease.endDate?.slice(0, 10) ?? '不定期'}
        </p>
        <p className="tw:pb-md tw:col-start-1">
          当前待收 {money(summary.totalDueAmount)}
        </p>
      </Card>
      <ChargeFields
        options={options}
        index={index}
        select={select}
        name={name}
        rename={rename}
        rate={rate}
        update={update}
        quantity={quantity}
        count={count}
        amount={money(amount)}
        balance={money(balance)}
        received={received}
        collection={
          canCollect && (
            <Card stack>
              <TextInput
                type="checkbox"
                label="同时登记本次费用已收清"
                checked={received}
                disabled={save.isPending}
                onChange={(e) => {
                  setCollect(e.target.checked);
                  setMethod(undefined);
                }}
              />
              {received && (
                <PaymentMethodField label="收款方式" onChange={setMethod} />
              )}
            </Card>
          )
        }
        disabled={!valid || save.isPending}
        error={
          amountError ? (
            <small role="alert">
              请调整单价或数量，收费金额须至少为 0.01 元且在有效范围内
            </small>
          ) : (
            <OperationError error={save.error} />
          )
        }
      />
    </FormStack>
  );
}
