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
  managementFee?: number | null;
  paymentDay?: number | null;
  waterUnitPrice?: number | null;
  powerUnitPrice?: number | null;
};

/** 编辑合同条款，水电价格在新房源中只读。 */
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
  const isManagementMode =
    lease.room.apartment.pricingMode === 'MANAGEMENT_FEE';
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
          managementFee: lease.managementFee,
          paymentDay: lease.paymentDay,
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
              managementFee: values.managementFee ?? undefined,
              paymentDay: values.paymentDay ?? undefined,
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
          name="managementFee"
          label="每期管理费"
          rules={[{ required: true }]}
        >
          <NumberInput min={0} />
        </Form.Item>
        <Form.Item
          name="paymentDay"
          label="每期付款日"
          rules={[{ required: true }]}
        >
          <NumberInput min={1} max={31} />
        </Form.Item>
        <Form.Item
          name="waterUnitPrice"
          label={isManagementMode ? '水费结算价（只读）' : '水费单价'}
          rules={[{ required: true }]}
        >
          <NumberInput min={0.01} disabled={isManagementMode} />
        </Form.Item>
        <Form.Item
          name="powerUnitPrice"
          label={isManagementMode ? '电费结算价（只读）' : '电费单价'}
          rules={[{ required: true }]}
        >
          <NumberInput min={0.01} disabled={isManagementMode} />
        </Form.Item>
      </Form>
    </FormSheet>
  );
}
