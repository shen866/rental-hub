import { workOrdersControllerComplete } from '@rental-hub/api-client';
import { Amount, OperatingAction } from '../../components/business';
import { read } from '@rental-hub/frontend/read';
export function CompleteOrder({
  id,
  close,
  onEdit,
  orderId,
}: {
  id: string;
  close: () => void;
  onEdit: () => void;
  orderId: string;
}) {
  return (
    <OperatingAction
      done={close}
      onChange={onEdit}
      id={id}
      title="提交完工"
      run={(f, r) =>
        workOrdersControllerComplete(
          orderId,
          { cost: Number(read(f, 'amount')) },
          r,
        )
      }
    >
      <Amount label="维修成本（元）" min={0} />
    </OperatingAction>
  );
}
