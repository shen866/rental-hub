import { useState } from 'react';
import {
  leasesControllerCorrectAmendment,
  leasesControllerCancelAmendment,
  masterLeasesControllerCorrectAmendment,
  masterLeasesControllerCancelAmendment,
  type LeaseRentChangeRecord,
  type MasterLeaseRentChangeRecord,
} from '@rental-hub/api-client';
import { read } from '@rental-hub/frontend/read';
import { money } from '../../lib/money';
import { DateField, Info, TextInput, Note } from '@rental-hub/ui';
import { Amount } from './Amount';
import { Reason } from './Reason';
import { OperatingAction } from './OperatingAction/OperatingAction';

type Pending =
  | { kind: 'tenant'; change: LeaseRentChangeRecord }
  | { kind: 'landlord'; change: MasterLeaseRentChangeRecord };
type Props = Pending & {
  apartmentId: string;
  contractId: string;
  cancel: boolean;
  done: () => void;
  cycle: 'MONTHLY' | 'QUARTERLY' | 'YEARLY';
};

/** 更正替换整份约定。保留未编辑的条款，始终提交打开任务时的原版本。 */
export function PendingRentChange(props: Props) {
  const [initial] = useState<Pending>(props);
  const { apartmentId, contractId, done, cancel, cycle } = props;
  const c = initial.change;
  const revision = c.revision ?? 0;
  const stale =
    c.id !== props.change.id || revision !== (props.change.revision ?? 0);
  const tenant = initial.kind === 'tenant' ? initial.change : undefined;
  const master = initial.kind === 'landlord' ? initial.change : undefined;
  const period = { MONTHLY: '月', QUARTERLY: '季', YEARLY: '年' }[
    c.rentCycle ?? cycle
  ];
  function save(form: FormData, request: RequestInit) {
    if (cancel) {
      const revoke = tenant
        ? leasesControllerCancelAmendment
        : masterLeasesControllerCancelAmendment;
      return revoke(contractId, c.id, { revision }, request);
    }
    const value = (name: string) =>
      form.has(name) ? Number(read(form, name)) : undefined;
    const terms = {
      revision,
      reason: read(form, 'reason'),
      rentAmount: value('rentAmount'),
      paymentDay: value('paymentDay'),
    };
    if (tenant)
      return leasesControllerCorrectAmendment(
        contractId,
        c.id,
        {
          ...terms,
          waterUnitPrice: value('waterUnitPrice'),
          powerUnitPrice: value('powerUnitPrice'),
          fees: tenant.fees?.map(({ name }, i) => ({
            name,
            amount: Number(read(form, 'fee' + i)),
          })),
        },
        request,
      );
    return masterLeasesControllerCorrectAmendment(
      contractId,
      c.id,
      {
        ...terms,
        depositAmount: value('deposit'),
        rentCycle: master?.rentCycle === 'MONTHLY' ? 'MONTHLY' : undefined,
        endDate: read(form, 'end') || master?.endDate,
        rentStartDate: read(form, 'start') || undefined,
        escalations: master?.escalations?.map(
          ({ startCycle, type, value }) => ({ startCycle, type, value }),
        ),
      },
      request,
    );
  }
  if (stale) return <Note>变更记录已更新，请返回重新核对。</Note>;
  return (
    <OperatingAction
      id={apartmentId}
      done={done}
      run={save}
      title={cancel ? '确认撤销变更' : '确认更正变更'}
      confirm={
        cancel
          ? '撤销 ' +
            c.effectiveDate +
            ' 的待生效变更？后续按仍有效的合同条款出账。'
          : undefined
      }
    >
      <Info label="生效日">{c.effectiveDate}</Info>
      <Info label="原变更原因">{c.reason}</Info>
      {cancel ? (
        <>
          {c.rentAmount != null && (
            <Info label={'待生效租金 / ' + period}>{money(c.rentAmount)}</Info>
          )}
          {c.paymentDay != null && (
            <Info label="付款日">{c.paymentDay} 日</Info>
          )}
          {c.endDate && <Info label="到期日">{c.endDate}</Info>}
          {c.depositAmount != null && (
            <Info label="押金">{money(c.depositAmount)}</Info>
          )}
        </>
      ) : (
        <>
          <small>只更正本次约定，生效日不变。</small>
          {c.rentAmount != null && (
            <Amount
              name="rentAmount"
              label={'每' + period + '租金（元）'}
              defaultValue={c.rentAmount}
            />
          )}
          {c.paymentDay != null && (
            <TextInput
              name="paymentDay"
              label="付款日"
              type="number"
              min={1}
              max={31}
              required
              defaultValue={c.paymentDay}
            />
          )}
          {tenant?.waterUnitPrice != null && (
            <Amount
              name="waterUnitPrice"
              label="水费单价"
              min={0}
              defaultValue={tenant.waterUnitPrice}
            />
          )}
          {tenant?.powerUnitPrice != null && (
            <Amount
              name="powerUnitPrice"
              label="电费单价"
              min={0}
              defaultValue={tenant.powerUnitPrice}
            />
          )}
          {tenant?.fees?.map((fee, i) => (
            <Amount
              key={fee.name}
              label={fee.name + '（元 / 期）'}
              name={'fee' + i}
              defaultValue={fee.amount}
            />
          ))}
          {master?.depositAmount != null && (
            <Amount
              name="deposit"
              label="押金（元）"
              min={0}
              defaultValue={master.depositAmount}
            />
          )}
          {master?.endDate && (
            <DateField
              showLabel
              name="end"
              label="合同到期日"
              required
              min={c.effectiveDate}
              defaultValue={master.endDate}
            />
          )}
          {master?.rentStartDate && (
            <DateField
              showLabel
              name="start"
              label="起收租日"
              required
              defaultValue={master.rentStartDate}
            />
          )}
          {master?.escalations && <small>本次保留原约定的递增安排。</small>}
          <Reason />
        </>
      )}
    </OperatingAction>
  );
}
