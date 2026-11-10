import { Button, Flex, Form, InputNumber, Select, Tooltip } from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { ESCALATION_TYPE, enumOptions } from '../../constants/enums';

/**
 * 递增档位编辑（签约/续租共用）：每档 = 起始周期 + 类型（按比例/按金额）+ 数值。
 * 到达起始周期当期生效，多档按起始周期升序依次应用（比例档乘法、金额档加法）。
 */
export function EscalationFields() {
  return (
    <Form.Item label="递增档位（可选）">
      <Form.List name="escalations">
        {(fields, { add, remove }) => (
          <Flex vertical gap={8}>
            {fields.map((field) => (
              <Flex key={field.key} gap={8} align="center">
                <Form.Item
                  name={[field.name, 'startCycle']}
                  rules={[{ required: true, message: '请输入起始周期' }]}
                  noStyle
                >
                  <InputNumber
                    min={1}
                    precision={0}
                    placeholder="请输入起始周期"
                    style={{ width: 110 }}
                  />
                </Form.Item>
                <Form.Item
                  name={[field.name, 'type']}
                  rules={[{ required: true, message: '请选择类型' }]}
                  noStyle
                >
                  <Select
                    options={enumOptions(ESCALATION_TYPE)}
                    placeholder="请选择类型"
                    style={{ width: 100 }}
                  />
                </Form.Item>
                {/* 数值约束随类型变化：比例 0-1，金额为元 */}
                <Form.Item
                  noStyle
                  dependencies={[['escalations', field.name, 'type']]}
                >
                  {({ getFieldValue }) => {
                    const isAmount =
                      getFieldValue(['escalations', field.name, 'type']) ===
                      'AMOUNT';
                    return (
                      <Form.Item
                        name={[field.name, 'value']}
                        rules={[{ required: true, message: '请输入数值' }]}
                        noStyle
                      >
                        <InputNumber
                          min={0}
                          style={{ flex: 1, width: '100%' }}
                          {...(isAmount
                            ? { precision: 2, placeholder: '请输入金额' }
                            : {
                                max: 1,
                                step: 0.01,
                                placeholder: '请输入比例',
                              })}
                        />
                      </Form.Item>
                    );
                  }}
                </Form.Item>
                <Tooltip title="删除这档递增">
                  <Button
                    type="text"
                    icon={<DeleteOutlined />}
                    onClick={() => remove(field.name)}
                  />
                </Tooltip>
              </Flex>
            ))}
            <Button
              type="dashed"
              icon={<PlusOutlined />}
              onClick={() => add({ type: 'RATE' })}
            >
              添加递增档
            </Button>
          </Flex>
        )}
      </Form.List>
    </Form.Item>
  );
}
