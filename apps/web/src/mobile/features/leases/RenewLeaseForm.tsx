import { Form, Input, Selector, Switch, Toast } from 'antd-mobile';
import {
  useLeasesControllerRenew,
  type LeaseDetailResponseDto,
  type RenewLeaseDtoRentCycle,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import NumberInput from '../../components/NumberInput';
import { errorMessage } from '../../lib/format';

type RenewDraft = {
  endDate: string;
  rentCycle: RenewLeaseDtoRentCycle[];
  rentAmount?: number | null;
  managementFee?: number | null;
  paymentDay?: number | null;
  waterUnitPrice?: number | null;
  powerUnitPrice?: number | null;
  roomDepositAmount?: number | null;
  keyDepositAmount?: number | null;
  autoRenew: boolean;
};

/** 创建接替的待首款租约，旧押金由后端结转。 */
export default function RenewLeaseForm({
  lease,
  open,
  onClose,
  onSaved,
}: {
  lease: LeaseDetailResponseDto;
  open: boolean;
  onClose: () => void;
  onSaved: (id?: string) => void;
}) {
  const [form] = Form.useForm<RenewDraft>();
  const renew = useLeasesControllerRenew({
    mutation: {
      onSuccess(response) {
        Toast.show('已生成待首款续租合同');
        onSaved(
          response.data && 'leaseId' in response.data
            ? response.data.leaseId
            : undefined,
        );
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
      title="租约续租"
      submitText="生成续租首期账单"
      loading={renew.isPending}
      onClose={onClose}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          endDate: '',
          rentCycle: [lease.rentCycle],
          rentAmount: lease.rentAmount,
          managementFee: lease.managementFee,
          paymentDay: lease.paymentDay,
          waterUnitPrice: lease.waterUnitPrice,
          powerUnitPrice: lease.powerUnitPrice,
          roomDepositAmount: lease.depositAmount,
          keyDepositAmount: lease.keyDepositAmount,
          autoRenew: lease.autoRenew,
        }}
        onFinish={(values: RenewDraft) =>
          renew.mutate({
            id: lease.id,
            data: {
              endDate: values.endDate,
              rentCycle: values.rentCycle[0],
              rentAmount: values.rentAmount ?? undefined,
              managementFee: values.managementFee ?? undefined,
              paymentDay: values.paymentDay ?? undefined,
              waterUnitPrice: values.waterUnitPrice ?? undefined,
              powerUnitPrice: values.powerUnitPrice ?? undefined,
              roomDepositAmount: values.roomDepositAmount ?? undefined,
              keyDepositAmount: values.keyDepositAmount ?? undefined,
              autoRenew: values.autoRenew,
            },
          })
        }
      >
        <Form.Item
          name="endDate"
          label="新租约结束日"
          rules={[{ required: true }]}
        >
          <Input type="date" />
        </Form.Item>
        <Form.Item
          name="rentCycle"
          label="付款方式"
          rules={[{ required: true }]}
        >
          <Selector
            options={[
              { label: '月付', value: 'MONTHLY' },
              { label: '季付', value: 'QUARTERLY' },
              { label: '年付', value: 'YEARLY' },
            ]}
          />
        </Form.Item>
        <Form.Item name="rentAmount" label="每期租金">
          <NumberInput min={0.01} />
        </Form.Item>
        <Form.Item name="managementFee" label="每期管理费">
          <NumberInput min={0} />
        </Form.Item>
        <Form.Item name="paymentDay" label="每期付款日">
          <NumberInput min={1} max={31} />
        </Form.Item>
        <Form.Item
          name="waterUnitPrice"
          label={isManagementMode ? '水费结算价（只读）' : '水费单价'}
        >
          <NumberInput min={0.01} disabled={isManagementMode} />
        </Form.Item>
        <Form.Item
          name="powerUnitPrice"
          label={isManagementMode ? '电费结算价（只读）' : '电费单价'}
        >
          <NumberInput min={0.01} disabled={isManagementMode} />
        </Form.Item>
        <Form.Item name="roomDepositAmount" label="房租押金">
          <NumberInput min={0} />
        </Form.Item>
        <Form.Item name="keyDepositAmount" label="钥匙押金">
          <NumberInput min={0} />
        </Form.Item>
        <Form.Item
          name="autoRenew"
          label="到期自动续租"
          valuePropName="checked"
        >
          <Switch />
        </Form.Item>
      </Form>
    </FormSheet>
  );
}
