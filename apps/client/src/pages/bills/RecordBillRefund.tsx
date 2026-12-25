import { billsControllerRecordRefund } from '@rental-hub/api-client';
import {
  Amount,
  OperatingAction,
  PaymentMethodField,
} from '../../components/business';
import { receipt } from '../../components/business/payment';
export function RecordBillRefund({
  id,
  close,
  item,
  refundAvailable,
}: {
  id: string;
  close: () => void;
  item: string;
  refundAvailable: number;
}) {
  return (
    <OperatingAction
      done={close}
      id={id}
      posting={['退付', item]}
      title="确认单据退付"
      run={(f, r, key) => billsControllerRecordRefund(item, receipt(f, key), r)}
    >
      <Amount defaultValue={refundAvailable} max={refundAvailable} />
      <PaymentMethodField />
    </OperatingAction>
  );
}
