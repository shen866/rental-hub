import { Form, Input } from 'antd-mobile';
import FormSection from '../../components/FormSection/FormSection';
import { amountRule } from '../../lib/amount-rule';

export type ApartmentFormValues = {
  name: string;
  address: string;
  defaultWaterUnitPrice?: string;
  defaultPowerUnitPrice?: string;
};

/** 新建和编辑公寓都填写基本资料及新签租约默认费率。 */
export default function ApartmentFields({
  grouped = false,
}: {
  grouped?: boolean;
}) {
  const identity = (
    <>
      <Form.Item
        name="name"
        label="公寓名称"
        rules={[
          { required: true, whitespace: true, message: '请输入公寓名称' },
        ]}
      >
        <Input className="field-input" maxLength={100} />
      </Form.Item>
      <Form.Item
        name="address"
        label="地址"
        rules={[{ required: true, whitespace: true, message: '请输入地址' }]}
      >
        <Input className="field-input" maxLength={200} />
      </Form.Item>
    </>
  );
  const rates = (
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
  return grouped ? (
    <>
      <FormSection title="公寓基本信息">{identity}</FormSection>
      <FormSection title="默认水电单价" columns={2}>
        {rates}
      </FormSection>
    </>
  ) : (
    <>
      {identity}
      <div className="form-field-pair">{rates}</div>
    </>
  );
}
