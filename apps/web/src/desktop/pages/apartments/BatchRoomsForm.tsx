import { Button, Form, Input, InputNumber, Space, Tooltip } from 'antd';
import type { FormInstance } from 'antd';
import { MinusCircleOutlined, PlusOutlined } from '@ant-design/icons';
import type { BatchRoomItemDto } from '@rental-hub/api-client';

export interface BatchRoomsFormValues {
  rooms: BatchRoomItemDto[];
}

interface BatchRoomsFormProps {
  /** 由父级（弹窗）持有的表单实例，便于在弹窗 onOk 中触发 submit */
  form: FormInstance<BatchRoomsFormValues>;
  onFinish: (values: BatchRoomsFormValues) => void;
}

/** 批量建房时录入房号、楼层和目标租金。 */
export default function BatchRoomsForm({
  form,
  onFinish,
}: BatchRoomsFormProps) {
  return (
    <Form<BatchRoomsFormValues>
      form={form}
      onFinish={onFinish}
      preserve={false}
      initialValues={{ rooms: [{}] }}
    >
      <Form.List name="rooms">
        {(fields, { add, remove }) => (
          <>
            {fields.map((field) => (
              <Space
                key={field.key}
                align="baseline"
                wrap
                style={{ display: 'flex', marginBottom: 8 }}
              >
                <Form.Item
                  name={[field.name, 'roomNo']}
                  rules={[{ required: true, message: '请输入房号' }]}
                >
                  <Input placeholder="房号" style={{ width: 140 }} />
                </Form.Item>
                <Form.Item name={[field.name, 'floor']}>
                  <InputNumber
                    aria-label="楼层"
                    precision={0}
                    placeholder="楼层"
                  />
                </Form.Item>
                <Form.Item name={[field.name, 'targetRent']}>
                  <InputNumber
                    min={0}
                    precision={2}
                    placeholder="目标租金"
                    style={{ width: 140 }}
                  />
                </Form.Item>
                <Tooltip title="删除此行">
                  <MinusCircleOutlined onClick={() => remove(field.name)} />
                </Tooltip>
              </Space>
            ))}
            <Button
              type="dashed"
              block
              icon={<PlusOutlined />}
              onClick={() => add()}
            >
              添加一行
            </Button>
          </>
        )}
      </Form.List>
    </Form>
  );
}
