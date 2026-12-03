import { CheckOutline } from 'antd-mobile-icons';
import {
  Input,
  Selector,
  Button,
  Form,
  Popup,
  Switch,
  Toast,
} from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import {
  useLeasesControllerRenew,
  type LeaseDetailResponseDto,
  type RenewLeaseDto,
} from '@rental-hub/api-client';
import { amountRule } from '../../lib/amount-rule';
import SheetFormLayout from '../../components/SheetFormLayout';
import SheetForm from '../../components/SheetForm';
import DateField from '../../components/DateField';
import { getErrorMessage } from '../../lib/format';
import LeaseFeeFields from './LeaseFeeFields';
import {
  validateLeaseFees,
  toLeaseFeeInputs,
  toLeaseFeeFormValues,
  type LeaseFeeFormValue,
} from './lease-fees';
import fieldStyles from '../../styles/fields.module.css';
import popupStyles from '../../styles/popup.module.css';

const rentCycles = [{ label: '月付', value: 'MONTHLY' }];

/** 沿用原合同续约，保留押金和账单历史。 */
export default function LeaseRenewPopup({
  lease,
  visible,
  onClose,
}: {
  lease: LeaseDetailResponseDto;
  visible: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const renew = useLeasesControllerRenew({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '原合同已续约' });
        onClose();
        await queryClient.invalidateQueries();
      },
      onError: (error) => {
        Toast.show({ icon: 'fail', content: getErrorMessage(error) });
      },
    },
  });

  const submit = (values: {
    endDate: string;
    rentCycle?: string[];
    rentAmount: string;
    paymentDay: string;
    waterUnitPrice: string;
    powerUnitPrice: string;
    autoRenew: boolean;
    fees?: LeaseFeeFormValue[];
  }) => {
    const dto: RenewLeaseDto = {
      endDate: values.endDate,
      rentCycle: values.rentCycle?.[0] as
        RenewLeaseDto['rentCycle'] | undefined,
      ...(values.rentAmount ? { rentAmount: Number(values.rentAmount) } : {}),
      paymentDay: Number(values.paymentDay),
      waterUnitPrice: Number(values.waterUnitPrice),
      powerUnitPrice: Number(values.powerUnitPrice),
      autoRenew: Boolean(values.autoRenew),
      fees: toLeaseFeeInputs(values.fees),
    };
    void renew.mutateAsync({ id: lease.id, data: dto });
  };

  return (
    <Popup
      visible={visible}
      onMaskClick={onClose}
      onClose={onClose}
      bodyClassName={`${popupStyles.bottomSheetBody}`}
      destroyOnClose
    >
      <SheetFormLayout title="续签合同" onClose={onClose}>
        <p className={popupStyles.popupSubtitle}>
          续约沿用原合同、押金和历史账单；未约定退房时到期自动转为不定期租约
        </p>
        <SheetForm
          initialValues={{
            rentCycle: [lease.rentCycle],
            rentAmount: String(lease.rentAmount),
            paymentDay: String(lease.paymentDay),
            waterUnitPrice: String(lease.waterUnitPrice),
            powerUnitPrice: String(lease.powerUnitPrice),
            autoRenew: lease.autoRenew,
            fees: toLeaseFeeFormValues(lease.fees),
          }}
          onFinish={submit}
          submitAction={
            <Button
              size="small"
              color="primary"
              type="submit"
              loading={renew.isPending}
              disabled={renew.isPending}
            >
              <CheckOutline aria-hidden="true" />
              确认续签
            </Button>
          }
        >
          <Form.Item
            name="endDate"
            label="续约后约定到期日"
            rules={[{ required: true }]}
          >
            <DateField />
          </Form.Item>
          <Form.Item name="rentCycle" label="付款周期">
            <Selector
              className={fieldStyles.fieldSelector}
              options={rentCycles}
              columns={2}
            />
          </Form.Item>
          <Form.Item name="rentAmount" rules={[amountRule()]} label="每期租金">
            <Input
              className={fieldStyles.fieldInput}

              inputMode="decimal"
            />
          </Form.Item>
          <Form.Item
            name="waterUnitPrice"
            label="水费单价"
            rules={[
              amountRule(0.01),
              { required: true, message: '请输入水费单价' },
            ]}
          >
            <Input
              className={fieldStyles.fieldInput}

              inputMode="decimal"
            />
          </Form.Item>
          <Form.Item
            name="powerUnitPrice"
            label="电费单价"
            rules={[
              amountRule(0.01),
              { required: true, message: '请输入电费单价' },
            ]}
          >
            <Input
              className={fieldStyles.fieldInput}

              inputMode="decimal"
            />
          </Form.Item>
          <Form.Item name="paymentDay" label="每月付款日">
            <Input
              className={fieldStyles.fieldInput}
              type="number"
              min={1}
              max={31}
            />
          </Form.Item>
          <Form.Item
            name="autoRenew"
            label="到期自动续租"
            valuePropName="checked"
          >
            <Switch />
          </Form.Item>
          <Form.Item
            name="fees"
            label="合同内附加费（选填）"
            rules={[{ validator: validateLeaseFees }]}
            validateTrigger="onBlur"
          >
            <LeaseFeeFields />
          </Form.Item>
        </SheetForm>
      </SheetFormLayout>
    </Popup>
  );
}
