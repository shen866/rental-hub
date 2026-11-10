import { Form, TextArea, Toast } from 'antd-mobile';
import {
  useExpensesControllerRecordUtilityBill,
  type Expense,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import NumberInput from '../../components/NumberInput';
import { errorMessage } from '../../lib/format';

type UtilityDraft = {
  waterAmount?: number | null;
  powerAmount?: number | null;
  note: string;
};

/** 录入房东直缴水电账单金额，由后端补齐应付条目。 */
export default function UtilityBillSheet({
  expense,
  onClose,
  onSaved,
}: {
  expense: Expense | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm<UtilityDraft>();
  const record = useExpensesControllerRecordUtilityBill({
    mutation: {
      onSuccess() {
        Toast.show('水电账单已录入');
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
      title="录入房东水电账单"
      submitText="保存并出账"
      loading={record.isPending}
      onClose={onClose}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{ waterAmount: 0, powerAmount: 0, note: '' }}
        onFinish={(values: UtilityDraft) =>
          expense &&
          record.mutate({
            id: expense.id,
            data: {
              waterAmount: values.waterAmount ?? 0,
              powerAmount: values.powerAmount ?? 0,
              note: values.note.trim() || undefined,
            },
          })
        }
      >
        <Form.Item
          name="waterAmount"
          label="水费金额"
          rules={[{ required: true }]}
        >
          <NumberInput min={0} />
        </Form.Item>
        <Form.Item
          name="powerAmount"
          label="电费金额"
          rules={[{ required: true }]}
        >
          <NumberInput min={0} />
        </Form.Item>
        <Form.Item name="note" label="备注">
          <TextArea rows={2} />
        </Form.Item>
      </Form>
    </FormSheet>
  );
}
