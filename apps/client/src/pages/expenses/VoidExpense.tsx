import { expensesControllerVoid } from '@rental-hub/api-client';
import { OperatingAction } from '../../components/business';
export function VoidExpense({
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
      title="作废应付"
      confirm="确认作废该应付单？已有付款的单据请先核对冲正。"
      run={(_, r) => expensesControllerVoid(item, r)}
    />
  );
}
