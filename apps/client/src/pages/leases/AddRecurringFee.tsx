import type { FormEvent } from 'react';
import { leaseChargesControllerCreate } from '@rental-hub/api-client';
import { MonthlyFees } from './MonthlyFees';
import { OperationError } from '../../components/business';
import {
  Button,
  FormStack,
  DrawerFooter,
  useConfirmation,
} from '@rental-hub/ui';
import { money } from '../../lib/money';
import { read } from '@rental-hub/frontend/read';
import { useRecurringWrite } from './useRecurringWrite';
export function AddRecurringFee({
  id,
  apartmentId,
  close,
  changed,
  startDate,
}: {
  id: string;
  apartmentId: string;
  close: () => void;
  changed: () => Promise<unknown>;
  startDate: string;
}) {
  const ask = useConfirmation();
  const save = useRecurringWrite(
    apartmentId,
    changed,
    (input: FormData, request: RequestInit) =>
      leaseChargesControllerCreate(
        id,
        {
          name: read(input, 'name'),
          monthlyAmount: Number(input.get('amount')),
          startDate,
        },
        request,
      ),
  );
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    if (save.isPending) return;
    const data = new FormData(form);
    void ask(
      read(data, 'name') +
        ' · 每月 ' +
        money(Number(data.get('amount'))) +
        '，确认增加约定费用？',
      { title: '核对费用', action: '确认增加' },
    ).then((ok) => {
      if (ok && form.isConnected) save.mutate(data, { onSuccess: close });
    });
  }
  return (
    <>
      <OperationError error={save.error} />
      <FormStack onSubmit={submit}>
        <MonthlyFees
          rows={[{ key: 'charge', nameField: 'name', amountField: 'amount' }]}
          hint={'可自定义费用名称，' + startDate + ' 起生效。'}
        />
        <DrawerFooter>
          <Button type="submit" disabled={save.isPending}>
            增加约定费用
          </Button>
        </DrawerFooter>
      </FormStack>
    </>
  );
}
