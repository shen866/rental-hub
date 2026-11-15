import { Button, Form, Input, InputNumber, Space } from 'antd';
import { MinusCircleOutlined, PlusOutlined } from '@ant-design/icons';

/** 租约附加费表单：名称 + 每期金额，可增删；提交时由页面过滤空行。 */
export function LeaseFeeFields({ disabled }: { disabled?: boolean }) {
  return (
    <Form.List name="fees">
      {(fields, { add, remove }) => (
        <>
          {fields.map((field) => (
            <Space
              key={field.key}
              align="baseline"
              style={{ display: 'flex', marginBottom: 8 }}
            >
              <Form.Item
                name={[field.name, 'name']}
                rules={[{ required: true, message: '请输入费用名称' }]}
                style={{ marginBottom: 0 }}
              >
                <Input
                  placeholder="如：物业费"
                  maxLength={50}
                  style={{ width: 180 }}
                />
              </Form.Item>
              <Form.Item
                name={[field.name, 'amount']}
                rules={[{ required: true, message: '请输入每期金额' }]}
                style={{ marginBottom: 0 }}
              >
                <InputNumber
                  min={0.01}
                  precision={2}
                  placeholder="每期金额"
                  style={{ width: 140 }}
                />
              </Form.Item>
              <Button
                type="text"
                danger
                icon={<MinusCircleOutlined />}
                aria-label="删除附加费"
                onClick={() => remove(field.name)}
              />
            </Space>
          ))}
          <Button
            type="dashed"
            block
            icon={<PlusOutlined />}
            disabled={disabled}
            onClick={() => add()}
          >
            添加固定费用
          </Button>
        </>
      )}
    </Form.List>
  );
}
