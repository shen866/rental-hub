import {
  masterLeasesControllerAmend,
  masterLeasesControllerCorrect,
  masterLeasesControllerPreviewAmendment,
  masterLeasesControllerPreviewCorrection,
  type MasterLease,
} from '@rental-hub/api-client';
import { Amount, OperatingAction, Reason } from '../../components/business';
import {
  DateField,
  shiftDay,
  TextInput,
  useConfirmation,
} from '@rental-hub/ui';
import { money } from '../../lib/money';
import { read } from '@rental-hub/frontend/read';
import { today } from '../../lib/today';

export const termTitles = {
  amend: '协商变更',
  edit: '编辑合同',
  depositCorrection: '更正押金',
  renew: '续签',
};
export type TermsTask = keyof typeof termTitles;

/** 更正绑定原合同版本及试算结果。续签只延长期限，不用原始租金覆盖已生效的协商价。 */
export function ContractTerms({
  id,
  m,
  task,
  done,
}: {
  id: string;
  m: MasterLease;
  task: TermsTask;
  done: () => void;
}) {
  const ask = useConfirmation();
  const end = m.endDate.slice(0, 10);
  const depositOnly = task === 'depositCorrection';
  const editing = task === 'edit' || depositOnly,
    renew = task === 'renew';
  return (
    <OperatingAction
      id={id}
      title={'确认' + termTitles[task]}
      done={done}
      run={async (f, r) => {
        const reason = read(f, 'reason');
        const endDate = read(f, 'end') || undefined;
        if (editing) {
          const input = {
            reason,
            revision: m.updatedAt,
            rentAmount: depositOnly ? m.rentAmount : Number(read(f, 'amount')),
            paymentDay: depositOnly
              ? m.paymentDay
              : Number(read(f, 'paymentDay')),
            depositAmount: Number(read(f, 'deposit')),
            startDate: depositOnly ? undefined : read(f, 'start'),
            rentStartDate: read(f, 'rentStart') || undefined,
            endDate,
          };
          const { data } = await masterLeasesControllerPreviewCorrection(
            m.id,
            input,
            r,
          );
          const changes = data.periods
            .map(
              (t) =>
                (t.proposedStart ?? t.previousStart) +
                ' ' +
                money(t.previousAmount) +
                ' → ' +
                money(t.proposedAmount),
            )
            .join('，');
          if (
            !(await ask(
              '更正合同将影响 ' +
                data.periods.length +
                ' 个账期。' +
                changes +
                ' 押金差额 ' +
                money(data.depositDifference) +
                '。确认保存？',
            ))
          )
            return false;
          return masterLeasesControllerCorrect(
            m.id,
            { ...input, previewToken: data.token },
            r,
          );
        }
        if (renew && (!endDate || endDate <= end))
          throw Error('续签结束日应晚于当前到期日');
        const input = {
          reason,
          effectiveDate: read(f, 'date'),
          ...(renew
            ? { endDate }
            : {
                rentAmount: Number(read(f, 'amount')),
                paymentDay: Number(read(f, 'paymentDay')),
                depositAmount: Number(read(f, 'deposit')),
              }),
        };
        const { data } = await masterLeasesControllerPreviewAmendment(
          m.id,
          input,
          r,
        );
        if (
          !(await ask(
            '从 ' +
              data.effectiveDate +
              ' 起按新条款出账。' +
              (renew
                ? '续签到 ' + endDate
                : '每期租金 ' +
                  money(Number(read(f, 'amount'))) +
                  '，付款日 ' +
                  read(f, 'paymentDay') +
                  '，押金 ' +
                  money(Number(read(f, 'deposit'))) +
                  '。') +
              '确认办理？',
          ))
        )
          return false;
        return masterLeasesControllerAmend(
          m.id,
          { ...input, expectedEffectiveDate: data.effectiveDate },
          r,
        );
      }}
    >
      <h3>{termTitles[task]}</h3>
      {depositOnly ? (
        <small>
          合同已退出，只更正原押金。原押金 {money(m.depositAmount)}
          ，退出收支保持不变。
        </small>
      ) : editing ? (
        <>
          <small>
            仅用于更正原始录入，后续协商变更继续适用。更正原到期日请单独选择日期。
          </small>
          <DateField
            showLabel
            required
            name="start"
            label="合同开始日"
            defaultValue={m.startDate.slice(0, 10)}
          />
          <DateField
            showLabel
            name="rentStart"
            label="起收租日"
            defaultValue={m.rentStartDate?.slice(0, 10)}
          />
          <DateField showLabel name="end" label="更正原到期日（选填）" />
        </>
      ) : (
        <DateField
          showLabel
          required
          name="date"
          label="协商日"
          min={today()}
          defaultValue={today()}
        />
      )}
      {renew ? (
        <>
          <small>当前到期日 {end}，沿用原租金及递增安排。</small>
          <DateField
            showLabel
            required
            name="end"
            label="续签结束日"
            min={shiftDay(end, 1)}
          />
        </>
      ) : (
        <>
          {!depositOnly && (
            <>
              {' '}
              <Amount label="每期租金" defaultValue={m.rentAmount} />
              <TextInput
                label="付款日"
                name="paymentDay"
                type="number"
                required
                min={1}
                max={31}
                defaultValue={m.paymentDay}
              />
            </>
          )}
          <Amount
            label="押金"
            name="deposit"
            min={0}
            defaultValue={m.depositAmount}
          />
        </>
      )}
      <Reason />
    </OperatingAction>
  );
}
