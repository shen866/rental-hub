import { billsControllerVoid } from '@rental-hub/api-client';
import { OperatingAction, Reason } from '../../components/business';
import { read } from '@rental-hub/frontend/read';
export function VoidBill({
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
      title="确认作废"
      confirm="确认作废本项费用？"
      run={(f, r) =>
        billsControllerVoid(item, { reason: read(f, 'reason') }, r)
      }
    >
      <Reason />
    </OperatingAction>
  );
}
