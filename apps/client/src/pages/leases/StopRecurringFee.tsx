import type { FormEvent } from 'react';
import {
  leaseChargesControllerStop,
  type LeaseCharge,
} from '@rental-hub/api-client';
import { Choice, DateField, FormItem } from '../../components/ui';
import { OperationError } from '../../components/business';
import {
  Button,
  FormStack,
  DrawerFooter,
  useConfirmation,
} from '../../components/ui';
import { money } from '../../lib/money';
import { read } from '../../lib/read';
import { useRecurringWrite } from './useRecurringWrite';
export function StopRecurringFee({
  id,
  apartmentId,
  close,
  changed,
  today,
  active,
}: {
  id: string;
  apartmentId: string;
  close: () => void;
  changed: () => Promise<unknown>;
  today: string;
  active: Pick<LeaseCharge, 'name' | 'monthlyAmount' | 'id'>[];
}) {
  const ask = useConfirmation();
  const save = useRecurringWrite(
    apartmentId,
    changed,
    (
      { chargeId, stopDate }: { chargeId: string; stopDate: string },
      request: RequestInit,
    ) => leaseChargesControllerStop(id, chargeId, { stopDate }, request),
  );
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const selected = read(data, 'charge');
    const stopDate = read(data, 'stopDate');
    const charge = active.find((c) => c.id === selected);
    if (!charge || save.isPending) return;
    void ask(
      '确认停用 ' +
        charge.name +
        '？最后使用日为 ' +
        stopDate +
        '，已出账金额不变。',
    ).then((ok) => {
      if (ok && form.isConnected)
        save.mutate({ chargeId: charge.id, stopDate }, { onSuccess: close });
    });
  }
  return (
    <>
      <OperationError error={save.error} />
      <FormStack onSubmit={submit}>
        <FormItem label="选择费用">
          <Choice
            label="选择费用"
            name="charge"
            required
            defaultValue=""
            options={[
              { value: '', label: '请选择要停用的费用', disabled: true },
              ...active.map((c) => ({
                value: c.id,
                label: c.name + ' · ' + money(c.monthlyAmount) + ' / 月',
              })),
            ]}
          />
        </FormItem>
        <FormItem label="最后使用日">
          <DateField
            label="最后使用日"
            name="stopDate"
            required
            defaultValue={today}
          />
        </FormItem>
        <DrawerFooter>
          <Button type="submit" tone="danger" disabled={save.isPending}>
            停用费用
          </Button>
        </DrawerFooter>
      </FormStack>
    </>
  );
}
