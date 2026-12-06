import type { ReactNode } from 'react';
import Form from '../../../components/Form';
import { amountRule } from '../../../lib/amount-rule';
import { Input, TextArea } from 'antd-mobile';
import CheckoutExtraFeeFields from './CheckoutExtraFeeFields';

/** 记录原房验收产生的扣款、零星费用与说明。 */
export default function CheckoutInspectionFeeFields({
  fullWidthClassName,
  children,
}: {
  fullWidthClassName?: string;
  children?: ReactNode;
}) {
  return (
    <>
      <Form.Item
        name="damageDeduction"
        rules={[amountRule()]}
        label="损坏扣款（元）"
      >
        <Input
          className="field-input"

          inputMode="decimal"
        />
      </Form.Item>
      {children ?? (
        <Form.Item
          className={fullWidthClassName}
          name="extraFees"
          label="其他费用"
        >
          <CheckoutExtraFeeFields />
        </Form.Item>
      )}
      <Form.Item
        className={fullWidthClassName}
        name="inspectionNote"
        label="验收说明"
      >
        <TextArea
          showCount
          className="field-textarea"
          placeholder="请输入房屋验收情况"
          autoSize={{ minRows: 2 }}
        />
      </Form.Item>
    </>
  );
}
