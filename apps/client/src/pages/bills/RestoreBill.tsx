import { billsControllerRestore } from '@rental-hub/api-client';
import { Reason, OperatingAction } from '../../components/business';
import { read } from '@rental-hub/frontend/read';
import { money } from '../../lib/money';
export function RestoreBill({
  id,
  close,
  item,
  recoverableAmount,
}: {
  id: string;
  close: () => void;
  item: string;
  recoverableAmount: number;
}) {
  return (
    <OperatingAction
      done={close}
      id={id}
      title="确认恢复"
      confirm={'确认将 ' + money(recoverableAmount) + ' 恢复为应收？'}
      run={(f, r) =>
        billsControllerRestore(item, { note: read(f, 'reason') }, r)
      }
    >
      <Reason />
    </OperatingAction>
  );
}
