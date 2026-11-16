import { Button, Form } from 'antd-mobile';
import { Input } from './FieldControls';

/** 所有合同附加费使用同一名称、每期金额表单，支持增删。 */
export default function LeaseFeeFields() {
  return (
    <Form.Array
      name="fees"
      renderAdd={() => '添加附加费'}
      onAdd={({ add }) => add({ name: '', amount: '' })}
    >
      {(fields, { remove }) =>
        fields.map((field) => (
          <div key={field.key}>
            <Form.Item
              name={[field.index, 'name']}
              label="附加费名称"
              rules={[
                { required: true, whitespace: true, message: '请输入费用名称' },
              ]}
            >
              <Input placeholder="如管理费、网费" maxLength={50} />
            </Form.Item>
            <Form.Item
              name={[field.index, 'amount']}
              label="每期金额（元）"
              rules={[
                { required: true, message: '请输入每期金额' },
                {
                  validator: (_, value: string) =>
                    Number(value) > 0
                      ? Promise.resolve()
                      : Promise.reject(new Error('金额必须大于 0')),
                },
              ]}
            >
              <Input type="number" inputMode="decimal" min={0.01} step={0.01} />
            </Form.Item>
            <Button
              size="small"
              color="danger"
              fill="none"
              onClick={() => remove(field.index)}
            >
              删除附加费
            </Button>
          </div>
        ))
      }
    </Form.Array>
  );
}
