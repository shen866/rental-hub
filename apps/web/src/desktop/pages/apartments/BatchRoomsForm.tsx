import { Button, Form, Input, InputNumber, Select, Space, Tooltip } from 'antd';
import type { FormInstance } from 'antd';
import { MinusCircleOutlined, PlusOutlined } from '@ant-design/icons';
import type { BatchRoomItemDto } from '@rental-hub/api-client';
import {
  enumOptions,
  ROOM_FURNISHING,
  ROOM_LAYOUT,
} from '../../constants/enums';

export interface BatchRoomsFormValues {
  rooms: BatchRoomItemDto[];
}

interface BatchRoomsFormProps {
  /** 由父级（弹窗）持有的表单实例，便于在弹窗 onOk 中触发 submit */
  form: FormInstance<BatchRoomsFormValues>;
  onFinish: (values: BatchRoomsFormValues) => void;
}

/** 批量建房表单：纯表单组件，不持有 mutation 与弹窗状态 */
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
                <Form.Item name={[field.name, 'floor']}>
                  <InputNumber
                    precision={0}
                    placeholder="楼层"
                    style={{ width: 90 }}
                  />
                </Form.Item>
                <Form.Item
                  name={[field.name, 'roomNo']}
                  rules={[{ required: true, message: '请输入房号' }]}
                >
                  <Input placeholder="房号" style={{ width: 110 }} />
                </Form.Item>
                <Form.Item
                  name={[field.name, 'layout']}
                  rules={[{ required: true, message: '请选择户型' }]}
                >
                  <Select
                    placeholder="户型"
                    style={{ width: 130 }}
                    options={enumOptions(ROOM_LAYOUT)}
                  />
                </Form.Item>
                <Form.Item name={[field.name, 'area']}>
                  <InputNumber
                    min={0}
                    precision={2}
                    placeholder="面积"
                    style={{ width: 110 }}
                  />
                </Form.Item>
                <Form.Item name={[field.name, 'targetRent']}>
                  <InputNumber
                    min={0}
                    precision={2}
                    placeholder="目标租金"
                    style={{ width: 120 }}
                  />
                </Form.Item>
                <Form.Item name={[field.name, 'furnishings']}>
                  <Select
                    mode="multiple"
                    placeholder="配置"
                    style={{ width: 180 }}
                    options={enumOptions(ROOM_FURNISHING)}
                    maxTagCount="responsive"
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
