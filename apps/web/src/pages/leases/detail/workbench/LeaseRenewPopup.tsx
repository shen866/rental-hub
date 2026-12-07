import LeaseTermOptions from '../../LeaseTermOptions';
import { leaseEndDate, termRule } from '../../lease-term';
import Form from '../../../../components/Form';
import FullPageTaskLayout from '../../../../components/FullPageTaskLayout';
import { CheckOutline } from 'antd-mobile-icons';
import { Input, Switch, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import {
  useLeasesControllerRenew,
  type LeaseDetailResponseDto,
  type RenewLeaseDto,
} from '@rental-hub/api-client';
import { amountRule } from '../../../../lib/amount-rule';
import dayjs from 'dayjs';
import { businessToday, getErrorMessage } from '../../../../lib/format';
import LeaseFeeFields from '../../LeaseFeeFields';
import {
  validateLeaseFees,
  monthlyAmount,
  toLeaseFeeInputs,
  toLeaseFeeFormValues,
  type LeaseFeeFormValue,
} from '../../lease-fees';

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
  const startDate = dayjs(lease.endDate ?? businessToday())
    .add(1, 'day')
    .format('YYYY-MM-DD');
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
    termMonths: string;
    rentAmount: string;
    paymentDay: string;
    waterUnitPrice: string;
    powerUnitPrice: string;
    autoRenew: boolean;
    fees?: LeaseFeeFormValue[];
  }) => {
    const dto: RenewLeaseDto = {
      endDate: leaseEndDate(startDate, values.termMonths),
      rentCycle: 'MONTHLY',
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
    <FullPageTaskLayout label="续签合同" visible={visible} onClose={onClose}>
      <p className="supporting-text form-hint">
        续约沿用原合同、押金和历史账单；约定自动续住时，到期后生成无固定期限的新租约
      </p>
      <Form
        initialValues={{
          rentAmount: String(monthlyAmount(lease.rentAmount, lease.rentCycle)),
          paymentDay: String(lease.paymentDay),
          waterUnitPrice: String(lease.waterUnitPrice),
          powerUnitPrice: String(lease.powerUnitPrice),
          autoRenew: lease.autoRenew,
          fees: toLeaseFeeFormValues(
            lease.effectiveFees ?? lease.fees,
            lease.rentCycle,
          ),
        }}
        onFinish={submit}
        footer={
          <Form.Submit
            size="small"
            color="primary"

            loading={renew.isPending}
            disabled={renew.isPending}
          >
            <CheckOutline aria-hidden="true" />
            确认续签
          </Form.Submit>
        }
      >
        <Form.Item label="续约开始日期">{startDate}</Form.Item>
        <Form.Item
          name="termMonths"
          label="续租月数"
          rules={[{ required: true }, termRule(startDate)]}
        >
          <LeaseTermOptions startDate={startDate} />
        </Form.Item>
        <Form.Item name="rentAmount" rules={[amountRule()]} label="每月租金">
          <Input
            className="field-input"

            inputMode="decimal"
          />
        </Form.Item>
        <div className="form-field-pair">
          <Form.Item
            name="waterUnitPrice"
            label="水费单价"
            rules={[
              amountRule(0.01),
              { required: true, message: '请输入水费单价' },
            ]}
          >
            <Input
              className="field-input"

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
              className="field-input"

              inputMode="decimal"
            />
          </Form.Item>
        </div>
        <div className="form-field-pair">
          <Form.Item name="paymentDay" label="每月付款日">
            <Input className="field-input" type="number" min={1} max={31} />
          </Form.Item>
          <Form.Item
            name="autoRenew"
            label="到期自动续租"
            valuePropName="checked"
          >
            <Switch />
          </Form.Item>
        </div>
        <Form.Item
          name="fees"
          label="合同内附加费"
          rules={[{ validator: validateLeaseFees }]}
          validateTrigger="onBlur"
        >
          <LeaseFeeFields />
        </Form.Item>
      </Form>
    </FullPageTaskLayout>
  );
}
