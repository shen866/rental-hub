import { Input } from 'antd-mobile';
import Form from '../../components/Form';
import { amountRule } from '../../lib/amount-rule';

/** 新签租约的默认单价，留空表示未设置。 */
export default function ApartmentRateFields() {
  return (
    <>
      <Form.Item
        name="defaultWaterUnitPrice"
        label="默认水费单价（元/吨）"
        rules={[amountRule(0.01, 99999999.99)]}
      >
        <Input
          className="field-input"
          inputMode="decimal"
          placeholder="未设置"
        />
      </Form.Item>
      <Form.Item
        name="defaultPowerUnitPrice"
        label="默认电费单价（元/度）"
        rules={[amountRule(0.01, 99999999.99)]}
      >
        <Input
          className="field-input"
          inputMode="decimal"
          placeholder="未设置"
        />
      </Form.Item>
    </>
  );
}
