import ActionButton from '../../components/ActionButton';
import { CheckOutline } from 'antd-mobile-icons';
import LeaseFeeFields from '../../components/LeaseFeeFields';
import {
  toLeaseFeeInputs,
  toLeaseFeeFormValues,
  type LeaseFeeFormValue,
} from '../../lib/lease-fees';
import { Form, Popup, Switch, Toast } from 'antd-mobile';
import { Input } from '../../components/FieldControls';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { leasesControllerUpdate } from '@rental-hub/api-client';
import type { LeaseDetailResponseDto } from '@rental-hub/api-client';
import DateField from '../../components/DateField';
import { getErrorMessage } from '../../lib/format';
import popupStyles from '../../styles/popup.module.css';

interface EditForm {
  fees?: LeaseFeeFormValue[];
  endDate: string;
  rentAmount: string;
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
  const mutation = useMutation({
    mutationFn: (values: EditForm) =>
      leasesControllerUpdate(lease.id, {
        ...(values.endDate ? { endDate: values.endDate } : {}),
        rentAmount: Number(values.rentAmount),
        paymentDay: Number(values.paymentDay),
        waterUnitPrice: Number(values.waterUnitPrice),
        powerUnitPrice: Number(values.powerUnitPrice),
        autoRenew: values.autoRenew,
        fees: toLeaseFeeInputs(values.fees),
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
    paymentDay: String(lease.paymentDay),
    waterUnitPrice: String(lease.waterUnitPrice),
    powerUnitPrice: String(lease.powerUnitPrice),
    autoRenew: lease.autoRenew,
    fees: toLeaseFeeFormValues(lease.fees),
  };
  return (
    <Popup
      visible={visible}
      onMaskClick={onClose}
      onClose={onClose}
      bodyClassName={`${popupStyles.bottomSheetBody}`}
      showCloseButton
      destroyOnClose
    >
      <div className={popupStyles.formPopup}>
        <h2 className={popupStyles.popupTitle}>变更合同</h2>
        <p className={popupStyles.popupSubtitle}>变更将保留历史条款记录</p>
        <Form
          initialValues={initialValues}
          onFinish={(values: EditForm) => void mutation.mutateAsync(values)}
          footer={
            <ActionButton
              icon={<CheckOutline />}
              block
              color="primary"
              type="submit"
              loading={mutation.isPending}
              disabled={mutation.isPending}
            >
              保存变更
            </ActionButton>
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
          <Form.Item
            name="waterUnitPrice"
            label="水费单价"
            rules={[{ required: true, message: '请输入水费单价' }]}
          >
            <Input type="number" inputMode="decimal" min={0.01} />
          </Form.Item>
          <Form.Item
            name="powerUnitPrice"
            label="电费单价"
            rules={[{ required: true, message: '请输入电费单价' }]}
          >
            <Input type="number" inputMode="decimal" min={0.01} />
          </Form.Item>
          <Form.Item name="paymentDay" label="每月付款日">
            <Input type="number" min={1} max={31} />
          </Form.Item>
          <Form.Item name="autoRenew" label="自动续租" valuePropName="checked">
            <Switch />
          </Form.Item>
          <LeaseFeeFields />
        </Form>
      </div>
    </Popup>
  );
}
