import { Input, Selector, TextArea, Form } from 'antd-mobile';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import { paymentMethodLabels } from '../../lib/labels';
import DateField from '../../components/DateField';
import CheckoutKeyCountField from './CheckoutKeyCountField';
import CheckoutExtraFeeFields from './CheckoutExtraFeeFields';
import type { CheckoutSettlementFormValues } from './checkout-settlement';
import fieldStyles from '../../styles/fields.module.css';

const paymentOptions = Object.entries(paymentMethodLabels).map(
  ([value, label]) => ({ value, label }),
);

const directionOptions = [
  { label: '净补收（租客付款）', value: 'COLLECT' },
  { label: '净退付（退给租客）', value: 'REFUND' },
  { label: '两清（无收退）', value: 'NONE' },
];

/** 退租结算与换房共用的验收、租金及现场收退字段。 */
export default function CheckoutSettlementFields({
  step,
  allowDaily = true,
  leaseId,
}: {
  step: 0 | 1;
  allowDaily?: boolean;
  leaseId: string;
}) {
  const { user } = useAuth();
  const canRefund = hasPermission(user, 'payment:refund');
  const canCollect = hasPermission(user, 'payment:collect');
  return (
    <>
      <div hidden={step !== 0}>
        <Form.Item
          name="rentSettlementMode"
          label="租金结算方式"
          rules={[{ required: true, message: '请选择租金结算方式' }]}
        >
          <Selector
            className={fieldStyles.fieldSelector}
            options={[
              { label: '按月结算（当月不退）', value: 'MONTHLY' },
              ...(allowDaily ? [{ label: '转日租结算', value: 'DAILY' }] : []),
            ]}
          />
        </Form.Item>
        <Form.Subscribe to={['rentSettlementMode']}>
          {(_, form) => {
            const mode = (
              form.getFieldValue('rentSettlementMode') as
                CheckoutSettlementFormValues['rentSettlementMode'] | undefined
            )?.[0];
            if (mode !== 'DAILY') return null;
            return (
              <>
                <Form.Item
                  name="dailyRent"
                  label="独立日租金（元/天）"
                  rules={[
                    { required: true, message: '转日租必须填写独立日租金' },
                  ]}
                >
                  <Input
                    className={fieldStyles.fieldInput}
                    type="number"
                    inputMode="decimal"
                    min={0.01}
                    step={0.01}
                    placeholder="不使用月租金折算"
                  />
                </Form.Item>
                <Form.Item
                  name="dailyRentStartDate"
                  label="转日租起始日（可选）"
                  extra="留空由后端按起租日和退租日推导；填写时须为租赁月边界"
                >
                  <DateField placeholder="留空自动推导" />
                </Form.Item>
              </>
            );
          }}
        </Form.Subscribe>
        <Form.Item name="finalWaterReading" label="终表水表读数（可选）">
          <Input
            className={fieldStyles.fieldInput}
            type="number"
            inputMode="decimal"
            min={0}
            step={0.01}
            placeholder="吨"
          />
        </Form.Item>
        <Form.Item name="finalPowerReading" label="终表电表读数（可选）">
          <Input
            className={fieldStyles.fieldInput}
            type="number"
            inputMode="decimal"
            min={0}
            step={0.01}
            placeholder="度"
          />
        </Form.Item>
        <Form.Item name="damageDeduction" label="损坏扣款（元）">
          <Input
            className={fieldStyles.fieldInput}
            type="number"
            inputMode="decimal"
            min={0}
            step={0.01}
          />
        </Form.Item>
        <CheckoutKeyCountField leaseId={leaseId} />
        <Form.Item name="extraFees" noStyle>
          <CheckoutExtraFeeFields />
        </Form.Item>
        <Form.Item name="inspectionNote" label="验收说明（可选）">
          <TextArea
            className={fieldStyles.fieldTextarea}
            placeholder="请输入房屋验收情况"
            autoSize={{ minRows: 2 }}
          />
        </Form.Item>
      </div>
      <div hidden={step !== 1}>
        <Form.Item
          name="settlementDirection"
          label="本次轧差结果"
          rules={[{ required: true, message: '请选择净补收、净退付或两清' }]}
          extra="最终净额由后端计算并复核；历史周期欠款须先结清"
        >
          <Selector
            className={fieldStyles.fieldSelector}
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
            const collect = direction === 'COLLECT';
            const refund = direction === 'REFUND';
            return (
              <>
                <Form.Item
                  name="paymentAmount"
                  label="净补收金额（元）"
                  rules={[
                    {
                      required: collect,
                      message: '净补收时必须填写后端轧差净额',
                    },
                  ]}
                  extra="净补收时须与后端计算净额完全一致"
                >
                  <Input
                    className={fieldStyles.fieldInput}
                    type="number"
                    inputMode="decimal"
                    min={0.01}
                    step={0.01}
                    placeholder={
                      collect ? '请输入全额补收金额' : '非净补收无需填写'
                    }
                  />
                </Form.Item>
                <Form.Item
                  name="paymentMethod"
                  label="净补收方式"
                  rules={[
                    { required: collect, message: '净补收时必须选择收款方式' },
                  ]}
                >
                  <Selector
                    className={fieldStyles.fieldSelector}
                    options={paymentOptions}
                    columns={3}
                  />
                </Form.Item>
                <Form.Item
                  name="refundMethod"
                  label="净退付 / 押金退付方式"
                  rules={[
                    { required: refund, message: '净退付时必须选择退付方式' },
                  ]}
                >
                  <Selector
                    className={fieldStyles.fieldSelector}
                    options={paymentOptions}
                    columns={3}
                  />
                </Form.Item>
              </>
            );
          }}
        </Form.Subscribe>
      </div>
    </>
  );
}
