import { Form, Input, Selector, Toast } from 'antd-mobile';
import { useRef } from 'react';
import {
  useExpensesControllerRecover,
  type Expense,
  type RecordDisbursementDtoMethod,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import NumberInput from '../../components/NumberInput';
import { errorMessage, money } from '../../lib/format';
import { createRequestId } from '../../lib/request';

type RecoveryDraft = {
  amount?: number | null;
  method: RecordDisbursementDtoMethod[];
  paidAt: string;
  note: string;
};

/** 登记多付应付的实际追回，后端写入负向付款流水并恢复应付状态。 */
export default function ExpenseRecoverySheet({
  expense,
  onClose,
  onSaved,
}: {
  expense: Expense | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm<RecoveryDraft>();
  const requestId = useRef(createRequestId());
  const recoverable = expense
    ? Math.max(0, expense.paidAmount - expense.totalAmount)
    : 0;
  const recover = useExpensesControllerRecover({
    mutation: {
      onSuccess() {
        Toast.show('追回已登记');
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
      title="登记多付追回"
      submitText="确认已实际追回"
      loading={recover.isPending}
      onClose={onClose}
    >
      {expense && (
        <>
          <p>可追回 {money(recoverable)}，仅登记已经实际收到的追回款。</p>
          <Form
            form={form}
            layout="vertical"
            initialValues={{
              amount: recoverable,
              method: ['BANK_TRANSFER'],
              paidAt: '',
              note: '',
            }}
            onFinish={(values: RecoveryDraft) =>
              recover.mutate({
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
              label="追回金额"
              rules={[{ required: true }]}
            >
              <NumberInput min={1} max={recoverable} />
            </Form.Item>
            <Form.Item
              name="method"
              label="追回方式"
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
            <Form.Item name="paidAt" label="实际追回日期">
              <Input type="date" />
            </Form.Item>
            <Form.Item name="note" label="备注">
              <Input maxLength={500} />
            </Form.Item>
          </Form>
        </>
      )}
    </FormSheet>
  );
}
