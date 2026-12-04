import { amountRule } from '../../../lib/amount-rule';
import { Input, Selector, Form } from 'antd-mobile';
import DateField from '../../../components/DateField';
import CheckoutInspectionFeeFields from './CheckoutInspectionFeeFields';
import CheckoutMeterField from './CheckoutMeterField';
import CheckoutPaymentFields from './CheckoutPaymentFields';
import CheckoutKeyCountField from './CheckoutKeyCountField';
import type { CheckoutSettlementFormValues } from './checkout-settlement';
import fieldStyles from '../../../styles/fields.module.css';

/** 按退租步骤展示租金、验收及现场收退字段。 */
export default function CheckoutSettlementFields({
  step,
  leaseId,
}: {
  step: 0 | 1;
  leaseId: string;
}) {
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
              { label: '转日租结算', value: 'DAILY' },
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
                    amountRule(0.01),
                    { required: true, message: '转日租必须填写独立日租金' },
                  ]}
                >
                  <Input
                    className={fieldStyles.fieldInput}

                    inputMode="decimal"
                    placeholder="不使用月租金折算"
                  />
                </Form.Item>
                <Form.Item
                  name="dailyRentStartDate"
                  label="转日租起始日"
                  extra="留空由后端按起租日和退租日推导；填写时须为租赁月边界"
                >
                  <DateField placeholder="留空自动推导" />
                </Form.Item>
              </>
            );
          }}
        </Form.Subscribe>
        <CheckoutMeterField meterType="WATER" />
        <CheckoutMeterField meterType="POWER" />
        <CheckoutKeyCountField leaseId={leaseId} />
        <CheckoutInspectionFeeFields />
      </div>
      <div hidden={step !== 1}>
        <CheckoutPaymentFields />
      </div>
    </>
  );
}
