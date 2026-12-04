import { amountRule } from '../../../lib/amount-rule';
import { Form, Input, TextArea } from 'antd-mobile';
import CheckoutExtraFeeFields from './CheckoutExtraFeeFields';
import fieldStyles from '../../../styles/fields.module.css';

/** 记录原房验收产生的扣款、零星费用与说明。 */
export default function CheckoutInspectionFeeFields({
  fullWidthClassName,
}: {
  fullWidthClassName?: string;
}) {
  return (
    <>
      <Form.Item
        name="damageDeduction"
        rules={[amountRule()]}
        label="损坏扣款（元）"
      >
        <Input
          className={fieldStyles.fieldInput}

          inputMode="decimal"
        />
      </Form.Item>
      <Form.Item
        className={fullWidthClassName}
        name="extraFees"
        label="其他费用"
      >
        <CheckoutExtraFeeFields />
      </Form.Item>
      <Form.Item
        className={fullWidthClassName}
        name="inspectionNote"
        label="验收说明"
      >
        <TextArea
          showCount
          className={fieldStyles.fieldTextarea}
          placeholder="请输入房屋验收情况"
          autoSize={{ minRows: 2 }}
        />
      </Form.Item>
    </>
  );
}
