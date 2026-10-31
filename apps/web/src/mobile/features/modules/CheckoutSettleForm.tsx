import { Form, Toast } from 'antd-mobile';
import { useCheckoutsControllerSettle } from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import { errorMessage } from '../../lib/format';
import TerminationSettlementFields from '../leases/TerminationSettlementFields';
import {
  toSettlementDto,
  type SettlementDraft,
} from '../leases/settlement-form';

/** 移动端两阶段退租结算，现场收退完成后才提交状态流转。 */
export default function CheckoutSettleForm({
  checkoutId,
  open,
  onClose,
  onSaved,
}: {
  checkoutId: string;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm<SettlementDraft>();
  const settle = useCheckoutsControllerSettle({
    mutation: {
      onSuccess() {
        Toast.show('现场结算已完成');
        onSaved();
        onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  return (
    <FormSheet
      open={open}
      form={form}
      title="退租现场结算"
      submitText="结清并完成退租"
      loading={settle.isPending}
      onClose={onClose}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          rentSettlementMode: 'MONTHLY',
          inspectionNote: '',
          paymentMethod: 'BANK_TRANSFER',
          refundMethod: 'BANK_TRANSFER',
        }}
        onFinish={(values: SettlementDraft) =>
          settle.mutate({ id: checkoutId, data: toSettlementDto(values) })
        }
      >
        <TerminationSettlementFields showRefund />
      </Form>
    </FormSheet>
  );
}
