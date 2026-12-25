import { workOrdersControllerComplete } from '@rental-hub/api-client';
import { Amount, OperatingAction } from '../../components/business';
import { read } from '../../lib/read';
export function CompleteOrder({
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
      done={close}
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
