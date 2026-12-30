import { useState } from 'react';
import {
  leaseChargesControllerChangePrice,
  leaseChargesControllerRemove,
  type LeaseCharge,
} from '@rental-hub/api-client';
import { Amount, OperatingAction } from '../../components/business';
import { Choice, FormItem, Note } from '../../components/ui';
import { money } from '../../lib/money';

export function ReviseRecurringFee({
  apartmentId,
  leaseId,
  charges,
  remove,
  close,
}: {
  apartmentId: string;
  leaseId: string;
  charges: LeaseCharge[];
  remove: boolean;
  close: () => void;
}) {
  const [selected, select] = useState(charges[0]?.id);
  const charge = charges.find((c) => c.id === selected);
  if (!charge) return <Note>费用已更新，请返回重新选择。</Note>;
  return (
    <OperatingAction
      key={selected}
      id={apartmentId}
      done={close}
      title={remove ? '确认删除费用' : '确认调价'}
      confirm={
        remove
          ? '永久删除未出账的「' + charge.name + '」？删除后不再出账。'
          : undefined
      }
      run={(form, request) =>
        remove
          ? leaseChargesControllerRemove(leaseId, selected, request)
          : leaseChargesControllerChangePrice(
              leaseId,
              selected,
              { monthlyAmount: Number(form.get('amount')) },
              request,
            )
      }
    >
      <FormItem label="选择费用">
        <Choice
          label="选择费用"
          value={selected}
          onChange={select}
          options={charges.map((c) => ({
            value: c.id,
            label:
              c.name +
              ' · ' +
              money(c.monthlyAmount) +
              ' / 月 · ' +
              c.startDate +
              ' 起',
          }))}
        />
      </FormItem>
      {remove ? (
        <small>仅可删除从未出账且没有预付覆盖的服务。</small>
      ) : (
        <Amount label="新月费（元）" defaultValue={charge.monthlyAmount} />
      )}
    </OperatingAction>
  );
}
