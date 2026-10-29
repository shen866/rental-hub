import { Form, Input, Switch, Toast } from 'antd-mobile';
import {
  useLeasesControllerUpdate,
  type LeaseDetailResponseDto,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import NumberInput from '../../components/NumberInput';
import { errorMessage } from '../../lib/format';

type LeaseDraft = {
  endDate?: string;
  autoRenew: boolean;
  rentAmount?: number | null;
  waterUnitPrice?: number | null;
  powerUnitPrice?: number | null;
};

/** 编辑当前契约允许调整的租约条款，不覆盖费用快照等其他字段。 */
export default function LeaseEditForm({
  lease,
  open,
  onClose,
  onSaved,
}: {
  lease: LeaseDetailResponseDto;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm<LeaseDraft>();
  const update = useLeasesControllerUpdate({
    mutation: {
      onSuccess() {
        Toast.show('租约条款已保存');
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
      title="编辑租约条款"
      submitText="保存"
      loading={update.isPending}
      onClose={onClose}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          endDate: lease.endDate ?? '',
          autoRenew: lease.autoRenew,
          rentAmount: lease.rentAmount,
          waterUnitPrice: lease.waterUnitPrice,
          powerUnitPrice: lease.powerUnitPrice,
        }}
        onFinish={(values: LeaseDraft) =>
          update.mutate({
            id: lease.id,
            data: {
              endDate: values.endDate || undefined,
              autoRenew: values.autoRenew,
              rentAmount: values.rentAmount ?? undefined,
              waterUnitPrice: values.waterUnitPrice ?? undefined,
              powerUnitPrice: values.powerUnitPrice ?? undefined,
            },
          })
        }
      >
        <Form.Item name="endDate" label="结束日期（不定期可留空）">
          <Input type="date" />
        </Form.Item>
        <Form.Item
          name="autoRenew"
          label="到期自动续租"
          valuePropName="checked"
        >
          <Switch />
        </Form.Item>
        <Form.Item
          name="rentAmount"
          label="每期租金"
          rules={[{ required: true }]}
        >
          <NumberInput min={1} />
        </Form.Item>
        <Form.Item
          name="waterUnitPrice"
          label="水费单价"
          rules={[{ required: true }]}
        >
          <NumberInput min={1} />
        </Form.Item>
        <Form.Item
          name="powerUnitPrice"
          label="电费单价"
          rules={[{ required: true }]}
        >
          <NumberInput min={1} />
        </Form.Item>
      </Form>
    </FormSheet>
  );
}
