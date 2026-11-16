import { Button, Form } from 'antd-mobile';
import { Input } from './FieldControls';

/** 退租时的卫生费等独立费用逐项保留名称、金额和说明。 */
export default function CheckoutExtraFeeFields() {
  return (
    <Form.Array
      name="extraFees"
      renderAdd={() => <span>添加卫生费等费用</span>}
      renderHeader={(field, { remove }) => (
        <Button
          size="mini"
          color="danger"
          fill="none"
          onClick={() => remove(field.index)}
        >
          删除费用
        </Button>
      )}
    >
      {(fields) =>
        fields.map((field) => (
          <div key={field.key}>
            <Form.Item
              name={[field.index, 'name']}
              label="费用名称"
              rules={[{ required: true, whitespace: true }]}
            >
              <Input placeholder="如卫生费" maxLength={50} />
            </Form.Item>
            <Form.Item
              name={[field.index, 'amount']}
              label="金额（元）"
              rules={[{ required: true }]}
            >
              <Input type="number" min={0.01} step={0.01} />
            </Form.Item>
            <Form.Item name={[field.index, 'note']} label="说明">
              <Input maxLength={500} />
            </Form.Item>
          </div>
        ))
      }
    </Form.Array>
  );
}
