import { billsControllerVoid } from '@rental-hub/api-client';
import { OperatingAction } from '../../components/business';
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
      run={(_, r) => billsControllerVoid(item, r)}
    />
  );
}
