import { paymentsControllerReverse } from '@rental-hub/api-client';
import { Reason, OperatingAction } from '../../components/business';
import { read } from '@rental-hub/frontend/read';
import { money } from '../../lib/money';
export function ReversePayment({
  id,
  close,
  paymentId,
  amount,
}: {
  id: string;
  close: () => void;
  paymentId: string;
  amount: number;
}) {
  return (
    <OperatingAction
      done={close}
      id={id}
      posting={['冲正收款', paymentId, amount]}
      title="确认冲正收款"
      confirm={'确认整笔冲正 ' + money(amount) + '？仅适用于收款登记错误。'}
      run={(f, r) =>
        paymentsControllerReverse(paymentId, { note: read(f, 'reason') }, r)
      }
    >
      <p>
        本笔净收 {money(amount)} → {money(0)}，冲正将保留原流水和更正原因。
      </p>
      <Reason />
    </OperatingAction>
  );
}
