import {
  leaseChargesControllerIncidental,
  type LeaseDetailResponseDto,
} from '@rental-hub/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useScope } from '../../auth/useScope';
import { OperationError } from '../../components/business';
import {
  Button,
  Card,
  FormStack,
  useDrawerBusy,
  useSuccess,
} from '../../components/ui';
import { money } from '../../lib/money';
import { ChargeFields } from './ChargeFields';

export type Props = {
  apartmentId: string;
  change?: () => void;
  lease: LeaseDetailResponseDto;
  day: string;
  done: () => void;
};

/** 同一张表单沿用请求号，收费确认仅出账。 */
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
  const { scope, label } = useScope();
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
  const balance = Number((summary.totalDueAmount + amount).toFixed(2));
  const amountError =
    Number(rate) > 0 &&
    Number(quantity) > 0 &&
    (!Number.isSafeInteger(product) || amount <= 0);
  const valid =
    !!name.trim() && Number(rate) > 0 && Number(quantity) > 0 && !amountError;
  const success = useSuccess();
  const save = useMutation({
    mutationFn: async () =>
      leaseChargesControllerIncidental(
        lease.id,
        {
          deferred: true,
          requestId,
          amount,
          name: name.trim(),
          date: day,
          note: rate + ' 元 × ' + quantity + unit,
        },
        (await scope.enter(apartmentId)).request,
      ),

    onSuccess: ({ data }) => {
      success('临时收费已加入待收账单 · ' + money(data.totalAmount ?? amount));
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
        <h3 className="tw:pt-md">
          {lease.tenant.name} ·{' '}
          {label(
            apartmentId,
            scope.apartments.find((a) => a.apartmentId === apartmentId)?.name ??
              '',
          )}{' '}
          · {lease.room.roomNo}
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
