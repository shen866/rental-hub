import { paymentsControllerRefund } from '@rental-hub/api-client';
import {
  Amount,
  OperatingAction,
  PaymentMethodField,
} from '../../components/business';
import { receipt } from '../../components/business/payment';
export function RefundPayment({
  id,
  close,
  paymentId,
  available,
}: {
  id: string;
  close: () => void;
  paymentId: string;
  available: number;
}) {
  return (
    <OperatingAction
      done={close}
      id={id}
      posting={['原款退款', paymentId]}
      title="确认已退款"
      run={(f, r, key) =>
        paymentsControllerRefund(paymentId, receipt(f, key), r)
      }
    >
      <Amount label="实退金额" max={available} defaultValue={available} />
      <PaymentMethodField />
    </OperatingAction>
  );
}
