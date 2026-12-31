import { billsControllerWriteOff } from '@rental-hub/api-client';
import { Reason, OperatingAction } from '../../components/business';
import { read } from '@rental-hub/frontend/read';
export function WriteOffBill({
  id,
  close,
  item,
}: {
  id: string;
  close: () => void;
  item: string;
}) {
  return (
    <OperatingAction
      done={close}
      id={id}
      title="核销剩余欠款"
      confirm="确认将无法收回的余额转入核销损失？"
      run={(f, r) =>
        billsControllerWriteOff(item, { note: read(f, 'reason') }, r)
      }
    >
      <Reason />
    </OperatingAction>
  );
}
