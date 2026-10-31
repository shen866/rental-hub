import { Dialog, Form, Toast } from 'antd-mobile';
import {
  useCheckoutsControllerSettle,
  type Checkout,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import { errorMessage } from '../../lib/format';
import TerminationSettlementFields from '../leases/TerminationSettlementFields';
import {
  toSettlementDto,
  type SettlementDraft,
} from '../leases/settlement-form';

/** 移动端两阶段退租结算，现场收退完成后才提交状态流转。 */
export default function CheckoutSettleForm({
  checkout,
  checkoutId,
  open,
  onClose,
  onSaved,
}: {
  checkout?: Checkout;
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

  /** 确认结算影响后，再提交后端统一轧差。 */
  const submit = async (values: SettlementDraft) => {
    const confirmed = await Dialog.confirm({
      title: '确认退租结算',
      content: '租金、水电、定损和押金将由后端统一轧差，提交后以结算结果为准。',
    });
    if (!confirmed) return;
    settle.mutate({ id: checkoutId, data: toSettlementDto(values) });
  };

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
          damageDeduction: checkout?.damageDeduction ?? null,
          finalWaterReading: checkout?.finalWaterReading ?? null,
          finalPowerReading: checkout?.finalPowerReading ?? null,
          inspectionNote: checkout?.inspectionNote ?? '',
          paymentMethod: 'BANK_TRANSFER',
          refundMethod: 'BANK_TRANSFER',
        }}
        onFinish={(values: SettlementDraft) => void submit(values)}
      >
        <TerminationSettlementFields showRefund />
      </Form>
    </FormSheet>
  );
}
