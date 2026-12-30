import { billsControllerRetryBilling } from '@rental-hub/api-client';
import { OperatingAction } from '../../components/business';
export function RetryBilling({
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
      title="重试计费"
      run={(_, r) => billsControllerRetryBilling(item, r)}
    />
  );
}
