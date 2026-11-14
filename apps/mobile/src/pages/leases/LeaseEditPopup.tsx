import { Button, Form, Input, Popup, Switch, Toast } from 'antd-mobile';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { leasesControllerUpdate } from '@rental-hub/api-client';
import type { LeaseDetailResponseDto } from '@rental-hub/api-client';
import DateField from '../../components/DateField';
import { getErrorMessage } from '../../lib/format';

interface EditForm {
  endDate: string;
  rentAmount: string;
  managementFee: string;
  paymentDay: string;
  waterUnitPrice: string;
  powerUnitPrice: string;
  autoRenew: boolean;
}

/** 变更生效租约的租金、费用和期限条款。 */
export default function LeaseEditPopup({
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
  const mutation = useMutation({
    mutationFn: (values: EditForm) =>
      leasesControllerUpdate(lease.id, {
        ...(values.endDate ? { endDate: values.endDate } : {}),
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
        autoRenew: values.autoRenew,
      }),
    onSuccess: async () => {
      Toast.show({ icon: 'success', content: '合同变更已保存' });
      onClose();
      await queryClient.invalidateQueries();
    },
    onError: (error) => {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
    },
  });
  const initialValues = {
    endDate: lease.endDate ?? '',
    rentAmount: String(lease.rentAmount),
    managementFee: String(lease.managementFee),
    paymentDay: String(lease.paymentDay),
    waterUnitPrice: String(lease.waterUnitPrice),
    powerUnitPrice: String(lease.powerUnitPrice),
    autoRenew: lease.autoRenew,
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
        <h2 className="popup-title">变更合同</h2>
        <p className="popup-subtitle">变更将保留历史条款记录</p>
        <Form
          initialValues={initialValues}
          onFinish={(values: EditForm) => void mutation.mutateAsync(values)}
          footer={
            <Button
              block
              color="primary"
              type="submit"
              loading={mutation.isPending}
            >
              保存变更
            </Button>
          }
        >
          <Form.Item
            name="endDate"
            label="结束日期"
            help="留空表示保持不定期租约"
          >
            <DateField />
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
          <Form.Item name="autoRenew" label="自动续租" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </div>
    </Popup>
  );
}
