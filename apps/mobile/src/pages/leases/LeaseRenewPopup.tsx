import {
  Button,
  Form,
  Input,
  Popup,
  Selector,
  Switch,
  Toast,
} from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import {
  useLeasesControllerRenew,
  type LeaseDetailResponseDto,
  type RenewLeaseDto,
} from '@rental-hub/api-client';
import DateField from '../../components/DateField';
import { getErrorMessage } from '../../lib/format';

const rentCycles = [
  { label: '月付', value: 'MONTHLY' },
  { label: '季付', value: 'QUARTERLY' },
  { label: '年付', value: 'YEARLY' },
];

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
  const pricingMode =
    lease.room?.apartment?.pricingMode ?? 'UTILITY_MARGIN_AND_MANAGEMENT_FEE';
  const hasManagementFee = pricingMode !== 'UTILITY_MARGIN';
  const hasUtilityRates = pricingMode !== 'MANAGEMENT_FEE';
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

  const submit = (values: Record<string, string | boolean | string[]>) => {
    const dto: RenewLeaseDto = {
      endDate: values.endDate as string,
      rentCycle: (values.rentCycle as string[] | undefined)?.[0] as
        RenewLeaseDto['rentCycle'] | undefined,
      rentAmount: Number(values.rentAmount),
      paymentDay: Number(values.paymentDay),
      ...(hasManagementFee
        ? { managementFee: Number(values.managementFee) }
        : {}),
      ...(hasUtilityRates
        ? {
            waterUnitPrice: Number(values.waterUnitPrice),
            powerUnitPrice: Number(values.powerUnitPrice),
          }
        : {}),
      autoRenew: Boolean(values.autoRenew),
    };
    void renew.mutateAsync({ id: lease.id, data: dto });
  };

  return (
    <Popup
      visible={visible}
      onMaskClick={onClose}
      onClose={onClose}
      bodyClassName="bottom-sheet-body"
      showCloseButton
      destroyOnClose
    >
      <div className="form-popup">
        <h2 className="popup-title">续签合同</h2>
        <p className="popup-subtitle">
          续约沿用原合同、押金和历史账单；未约定退房时到期自动转为不定期租约
        </p>
        <Form
          initialValues={{
            rentCycle: [lease.rentCycle],
            rentAmount: String(lease.rentAmount),
            managementFee: String(lease.managementFee),
            paymentDay: String(lease.paymentDay),
            waterUnitPrice: String(lease.waterUnitPrice),
            powerUnitPrice: String(lease.powerUnitPrice),
            autoRenew: lease.autoRenew,
          }}
          onFinish={submit}
          footer={
            <Button
              block
              color="primary"
              type="submit"
              loading={renew.isPending}
              disabled={renew.isPending}
            >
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
              className="mobile-selector"
              options={rentCycles}
              columns={2}
            />
          </Form.Item>
          <Form.Item name="rentAmount" label="每期租金">
            <Input type="number" inputMode="decimal" />
          </Form.Item>
          {hasManagementFee && (
            <Form.Item name="managementFee" label="管理费">
              <Input type="number" inputMode="decimal" />
            </Form.Item>
          )}
          {hasUtilityRates && (
            <>
              <Form.Item name="waterUnitPrice" label="水费单价">
                <Input type="number" inputMode="decimal" />
              </Form.Item>
              <Form.Item name="powerUnitPrice" label="电费单价">
                <Input type="number" inputMode="decimal" />
              </Form.Item>
            </>
          )}
          <Form.Item name="paymentDay" label="每月付款日">
            <Input type="number" min={1} max={31} />
          </Form.Item>
          <Form.Item
            name="autoRenew"
            label="到期自动续租"
            valuePropName="checked"
          >
            <Switch />
          </Form.Item>
        </Form>
      </div>
    </Popup>
  );
}
