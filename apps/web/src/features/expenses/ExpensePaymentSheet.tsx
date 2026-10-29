import { Form, Input, Selector, Toast } from 'antd-mobile';
import { useRef } from 'react';
import {
  useExpensesControllerPay,
  type Expense,
  type RecordDisbursementDtoMethod,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import NumberInput from '../../components/NumberInput';
import { errorMessage, money } from '../../lib/format';
import { createRequestId } from '../../lib/request';

type PaymentDraft = {
  amount?: number | null;
  method: RecordDisbursementDtoMethod[];
  paidAt: string;
  note: string;
};

/** 登记应付付款，并为一次付款意图保持幂等请求 ID。 */
export default function ExpensePaymentSheet({
  expense,
  onClose,
  onSaved,
}: {
  expense: Expense | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm<PaymentDraft>();
  const requestId = useRef(createRequestId());
  const remaining = expense ? expense.totalAmount - expense.paidAmount : 0;
  const pay = useExpensesControllerPay({
    mutation: {
      onSuccess() {
        Toast.show('付款已登记');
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
      open={!!expense}
      form={form}
      title="应付付款"
      submitText={`确认付款 ${money(remaining)}`}
      loading={pay.isPending}
      onClose={onClose}
    >
      {expense && (
        <Form
          form={form}
          layout="vertical"
          initialValues={{
            amount: remaining,
            method: ['BANK_TRANSFER'],
            paidAt: '',
            note: '',
          }}
          onFinish={(values: PaymentDraft) =>
            pay.mutate({
              id: expense.id,
              data: {
                requestId: requestId.current,
                amount: values.amount ?? 0,
                method: values.method[0],
                paidAt: values.paidAt || undefined,
                note: values.note.trim() || undefined,
              },
            })
          }
        >
          <Form.Item
            name="amount"
            label="付款金额"
            rules={[{ required: true }]}
          >
            <NumberInput min={1} max={remaining} />
          </Form.Item>
          <Form.Item
            name="method"
            label="付款方式"
            rules={[{ required: true }]}
          >
            <Selector
              options={[
                { label: '银行转账', value: 'BANK_TRANSFER' },
                { label: '微信', value: 'WECHAT' },
                { label: '支付宝', value: 'ALIPAY' },
                { label: '现金', value: 'CASH' },
              ]}
            />
          </Form.Item>
          <Form.Item name="paidAt" label="实际付款日期">
            <Input type="date" />
          </Form.Item>
          <Form.Item name="note" label="备注">
            <Input maxLength={500} />
          </Form.Item>
        </Form>
      )}
    </FormSheet>
  );
}
