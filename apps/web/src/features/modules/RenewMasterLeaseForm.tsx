import { Form, Input, Selector, Toast } from 'antd-mobile';
import {
  useMasterLeasesControllerRenew,
  type MasterLease,
  type MasterLeaseUtilityBillingMode,
  type RenewMasterLeaseDtoRentCycle,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import NumberInput from '../../components/NumberInput';
import { errorMessage } from '../../lib/format';

type RenewDraft = {
  endDate: string;
  rentCycle: RenewMasterLeaseDtoRentCycle[];
  rentAmount?: number | null;
  depositAmount?: number | null;
  utilityBillingMode: MasterLeaseUtilityBillingMode[];
  waterUnitPrice?: number | null;
  powerUnitPrice?: number | null;
  freeRentDays?: number | null;
};

/** 沿用当前合同条款创建接替合同，包括递增档位和水电结算方式。 */
export default function RenewMasterLeaseForm({
  lease,
  open,
  onClose,
  onSaved,
}: {
  lease: MasterLease;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm<RenewDraft>();
  const renew = useMasterLeasesControllerRenew({
    mutation: {
      onSuccess() {
        Toast.show('续租成功，已生成接替合同');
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
      title="拿房合同续租"
      submitText="确认续租"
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
          depositAmount: lease.depositAmount,
          utilityBillingMode: [lease.utilityBillingMode],
          waterUnitPrice: lease.waterUnitPrice,
          powerUnitPrice: lease.powerUnitPrice,
          freeRentDays: lease.freeRentDays,
        }}
        onFinish={(values: RenewDraft) =>
          renew.mutate({
            id: lease.id,
            data: {
              endDate: values.endDate,
              rentCycle: values.rentCycle[0],
              rentAmount: values.rentAmount ?? 0,
              depositAmount: values.depositAmount ?? 0,
              utilityBillingMode: values.utilityBillingMode[0],
              waterUnitPrice:
                values.utilityBillingMode[0] === 'METERED'
                  ? (values.waterUnitPrice ?? 0)
                  : undefined,
              powerUnitPrice:
                values.utilityBillingMode[0] === 'METERED'
                  ? (values.powerUnitPrice ?? 0)
                  : undefined,
              freeRentDays: values.freeRentDays ?? 0,
              escalations: lease.escalations,
            },
          })
        }
      >
        <Form.Item
          name="endDate"
          label="新合同结束日"
          rules={[{ required: true }]}
        >
          <Input type="date" />
        </Form.Item>
        <Form.Item name="rentCycle" label="账期">
          <Selector
            options={[
              { label: '月付', value: 'MONTHLY' },
              { label: '季付', value: 'QUARTERLY' },
              { label: '年付', value: 'YEARLY' },
            ]}
          />
        </Form.Item>
        <Form.Item
          name="rentAmount"
          label="整租租金"
          rules={[{ required: true }]}
        >
          <NumberInput min={0} />
        </Form.Item>
        <Form.Item name="depositAmount" label="付房东押金">
          <NumberInput min={0} />
        </Form.Item>
        <Form.Item name="utilityBillingMode" label="水电结算">
          <Selector
            options={[
              { label: '抄表结算', value: 'METERED' },
              { label: '房东直缴', value: 'LANDLORD_BILL' },
            ]}
          />
        </Form.Item>
        <Form.Item name="waterUnitPrice" label="水费单价">
          <NumberInput min={0} />
        </Form.Item>
        <Form.Item name="powerUnitPrice" label="电费单价">
          <NumberInput min={0} />
        </Form.Item>
        <Form.Item name="freeRentDays" label="免租天数">
          <NumberInput min={0} digits={0} />
        </Form.Item>
      </Form>
    </FormSheet>
  );
}
