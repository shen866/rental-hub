import { Input } from 'antd-mobile';
import Form from '../../components/Form';

export type ApartmentFormValues = {
  name: string;
  address: string;
  defaultWaterUnitPrice?: string;
  defaultPowerUnitPrice?: string;
};

/** 公寓基本资料。 */
export default function ApartmentFields({
  namePlaceholder,
  addressPlaceholder,
}: {
  namePlaceholder?: string;
  addressPlaceholder?: string;
}) {
  return (
    <>
      <Form.Item
        name="name"
        label="公寓名称"
        rules={[
          { required: true, whitespace: true, message: '请输入公寓名称' },
        ]}
      >
        <Input
          className="field-input"
          placeholder={namePlaceholder}
          maxLength={100}
        />
      </Form.Item>
      <Form.Item
        name="address"
        label="地址"
        rules={[{ required: true, whitespace: true, message: '请输入地址' }]}
      >
        <Input
          className="field-input"
          placeholder={addressPlaceholder}
          maxLength={200}
        />
      </Form.Item>
    </>
  );
}
