import { Selector, Form } from 'antd-mobile';
import PickerField from '../../../components/PickerField/PickerField';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import { paymentMethodLabels } from '../../../lib/labels';
import type { CheckoutSettlementFormValues } from './checkout-settlement';
import fieldStyles from '../../../styles/fields.module.css';

const paymentOptions = Object.entries(paymentMethodLabels).map(
  ([value, label]) => ({ value, label }),
);

const directionOptions = [
  { label: '租客补款', value: 'COLLECT' },
  { label: '退给租客', value: 'REFUND' },
  { label: '两清', value: 'NONE' },
];

/** 依据经办人权限登记结算方向和退付方式。 */
export default function CheckoutPaymentFields() {
  const { user } = useAuth();
  const canRefund = hasPermission(user, 'payment:refund');
  const canCollect = hasPermission(user, 'payment:collect');
  return (
    <>
      <Form.Item
        name="settlementDirection"
        label="本次收退方式"
        rules={[{ required: true, message: '请选择净补收、净退付或两清' }]}
        description="历史账期欠款须先结清，提交时核对最终净额。"
      >
        <Selector
          className={fieldStyles.fieldSelector}
          columns={3}
          options={directionOptions.filter(
            (option) =>
              (canRefund || option.value !== 'REFUND') &&
              (canCollect || option.value !== 'COLLECT'),
          )}
        />
      </Form.Item>
      <Form.Subscribe to={['settlementDirection']}>
        {(_, form) => {
          const direction = (
            form.getFieldValue('settlementDirection') as
              CheckoutSettlementFormValues['settlementDirection'] | undefined
          )?.[0];
          const refund = direction === 'REFUND';
          return (
            <Form.Item
              name="refundMethod"
              label={refund ? '退付方式' : '押金退付方式'}
              rules={[{ required: refund, message: '请选择退付方式' }]}
            >
              <PickerField title="选择退付方式" options={paymentOptions} />
            </Form.Item>
          );
        }}
      </Form.Subscribe>
    </>
  );
}
