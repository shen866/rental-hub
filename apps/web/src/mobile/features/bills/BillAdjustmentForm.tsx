import { Form, TextArea, Toast } from 'antd-mobile';
import {
  useBillsControllerAdjust,
  type BillDetailResponseDto,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import NumberInput from '../../components/NumberInput';
import { errorMessage } from '../../lib/format';

type AdjustmentDraft = {
  reason: string;
  amounts: Record<string, number | null>;
};

/** 按账单版本调整已确认费用项，并保留必填原因供审计。 */
export default function BillAdjustmentForm({
  bill,
  open,
  onClose,
  onSaved,
}: {
  bill: BillDetailResponseDto;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm<AdjustmentDraft>();
  const adjust = useBillsControllerAdjust({
    mutation: {
      onSuccess() {
        Toast.show('账单金额已调整');
        onSaved();
        onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const items = bill.items.filter(
    (item) => !item.confirmation || item.confirmation === 'CONFIRMED',
  );
  const submit = async () => {
    try {
      const values = await form.validateFields();
      adjust.mutate({
        id: bill.id,
        data: {
          revision: bill.revision,
          reason: values.reason.trim(),
          items: items.map((item) => ({
            itemId: item.id,
            amount: values.amounts[item.id] ?? 0,
          })),
        },
      });
    } catch {
      Toast.show('请完整填写费用金额与调整原因');
    }
  };
  return (
    <FormSheet
      open={open}
      title="调整账单金额"
      submitText="保存调整"
      loading={adjust.isPending}
      onClose={onClose}
      onSubmit={() => void submit()}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          reason: '',
          amounts: Object.fromEntries(
            items.map((item) => [item.id, item.amount]),
          ),
        }}
        onFinish={(values: AdjustmentDraft) =>
          adjust.mutate({
            id: bill.id,
            data: {
              revision: bill.revision,
              reason: values.reason.trim(),
              items: items.map((item) => ({
                itemId: item.id,
                amount: values.amounts[item.id] ?? 0,
              })),
            },
          })
        }
      >
        {items.map((item) => (
          <Form.Item
            key={item.id}
            name={['amounts', item.id]}
            label={`${item.name}（原额 ${item.amount}）`}
            rules={[{ required: true }]}
          >
            <NumberInput min={0} />
          </Form.Item>
        ))}
        <Form.Item
          name="reason"
          label="调整原因"
          rules={[{ required: true, whitespace: true }]}
        >
          <TextArea rows={3} maxLength={1000} />
        </Form.Item>
      </Form>
    </FormSheet>
  );
}
