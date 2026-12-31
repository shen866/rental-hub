import { useState } from 'react';
import {
  leasesControllerEditBeforeMoveIn,
  leasesControllerChangeDeposit,
  leasesControllerChangeTerm,
  type LeaseDetailResponseDto,
} from '@rental-hub/api-client';
import { Action } from '../../../components/business/OperatingAction/Action';
import { OperationError, Reason } from '../../../components/business';
import { TextInput, FormItem, DateField, Note } from '@rental-hub/ui';
import { read } from '@rental-hub/frontend/read';
import { money } from '../../../lib/money';
import { useLeaseWrite } from './useLeaseWrite';

/** 保留打开表单时的合同版本，提交时由后端复核首款、履约及关联记录。 */
export function LeaseTerms({
  mode,
  lease,
  apartmentId,
  changed,
  close,
}: {
  mode: 'edit' | 'term' | 'deposit';
  lease: LeaseDetailResponseDto;
  apartmentId: string;
  changed: () => Promise<void>;
  close: () => void;
}) {
  const write = useLeaseWrite(apartmentId, changed);
  const [original] = useState(lease);
  const {
    id,
    updatedAt: revision,
    depositAmount,
    endDate,
    autoRenew,
  } = original;
  const edit = mode === 'edit',
    deposit = mode === 'deposit';
  return (
    <Action
      title={edit ? '保存更正' : deposit ? '确认调整押金' : '保存租期与续住'}
      busy={write.isPending}
      error={<OperationError error={write.error} />}
      confirm={
        edit
          ? '重新生成首期账单，确认更正月租？'
          : deposit
            ? '按差额调整应收，实际收退仍需另行办理。确认调整？'
            : '确认调整合同租期及自动续住约定？'
      }
      onSubmit={(form) => {
        const reason = read(form, 'reason');
        write.mutate(
          async (req) => {
            if (edit) {
              if (!endDate) throw Error('缺少原合同到期日');
              await leasesControllerEditBeforeMoveIn(
                id,
                {
                  revision,
                  startDate: original.startDate.slice(0, 10),
                  endDate: endDate.slice(0, 10),
                  paymentDay: original.paymentDay,
                  rentAmount: Number(read(form, 'rent')),
                  depositAmount,
                  waterUnitPrice: original.waterUnitPrice,
                  powerUnitPrice: original.powerUnitPrice,
                  fees: original.fees.map(({ name, amount }) => ({
                    name,
                    amount,
                  })),
                  autoRenew,
                  note: original.note ?? '',
                },
                req,
              );
            } else if (deposit)
              await leasesControllerChangeDeposit(
                id,
                {
                  revision,
                  depositAmount: Number(read(form, 'deposit')),
                  reason,
                },
                req,
              );
            else
              await leasesControllerChangeTerm(
                id,
                {
                  revision,
                  endDate: read(form, 'end') || null,
                  autoRenew: form.has('autoRenew'),
                  reason,
                },
                req,
              );
          },
          { onSuccess: close },
        );
      }}
    >
      {edit ? (
        <>
          <Note>
            仅更正月租。原押金 {money(depositAmount)} 及其他条款不变。
          </Note>
          <TextInput
            decimal
            required
            label="更正后月租（元）"
            name="rent"
            min="0.01"
            defaultValue={String(original.rentAmount)}
          />
        </>
      ) : deposit ? (
        <>
          <Note>原约定押金 {money(depositAmount)}，本次不登记收退。</Note>
          <TextInput
            decimal
            required
            label="新约定押金（元）"
            name="deposit"
            min="0"
            defaultValue={String(depositAmount)}
          />
        </>
      ) : (
        <>
          <FormItem label="合同到期日">
            <DateField
              name="end"
              label="合同到期日"
              defaultValue={endDate?.slice(0, 10)}
              required={!!endDate}
            />
          </FormItem>
          <TextInput
            name="autoRenew"
            label="自动续住"
            type="checkbox"
            defaultChecked={autoRenew}
          />
        </>
      )}
      {!edit && <Reason />}
    </Action>
  );
}
