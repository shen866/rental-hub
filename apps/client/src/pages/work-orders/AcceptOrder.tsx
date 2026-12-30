import { workOrdersControllerAccept } from '@rental-hub/api-client';
import { OperatingAction } from '../../components/business';
export function AcceptOrder({
  id,
  close,
  orderId,
}: {
  id: string;
  close: () => void;
  orderId: string;
}) {
  return (
    <OperatingAction
      id={id}
      title="验收通过"
      done={close}
      run={(_, r) => workOrdersControllerAccept(orderId, r)}
    />
  );
}
