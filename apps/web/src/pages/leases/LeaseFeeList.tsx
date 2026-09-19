import {
  Button,
  Col,
  Form,
  InputNumber,
  Row,
  Select,
  Tooltip,
  Typography,
} from 'antd';
import { MinusCircleOutlined, PlusOutlined } from '@ant-design/icons';
import type { FeeType } from '@rental-hub/api-client';

interface LeaseFeeListProps {
  /** 可选附加费类型（来自附加费类型字典） */
  feeTypes: FeeType[];
}

/** 租约附加费明细：选择类型 + 每期金额，可增删。 */
export default function LeaseFeeList({ feeTypes }: LeaseFeeListProps) {
  const options = feeTypes.map((feeType) => ({
    label: feeType.name,
    value: feeType.id,
  }));

  return (
    <Form.List name="fees">
      {(fields, { add, remove }) => (
        <>
          {fields.length === 0 && (
            <div className="ux-note" style={{ marginBottom: 8 }}>
              没有附加费（如管理费、宽带、垃圾处理），可点击下方按钮添加。
            </div>
          )}
          {fields.length > 0 && (
            <Row gutter={8} style={{ marginBottom: 6 }}>
              <Col flex="160px">
                <Typography.Text type="secondary">类型</Typography.Text>
              </Col>
              <Col flex="auto">
                <Typography.Text type="secondary">
                  每期金额（元）
                </Typography.Text>
              </Col>
              <Col flex="32px" />
            </Row>
          )}
          {fields.map((field) => (
            <Row
              key={field.key}
              gutter={8}
              align="middle"
              style={{ marginBottom: 8 }}
            >
              <Col flex="160px">
                <Form.Item
                  name={[field.name, 'feeTypeId']}
                  noStyle
                  rules={[{ required: true, message: '请选择类型' }]}
                >
                  <Select
                    options={options}
                    placeholder="请选择类型"
                    style={{ width: '100%' }}
                  />
                </Form.Item>
              </Col>
              <Col flex="auto">
                <Form.Item
                  name={[field.name, 'amount']}
                  noStyle
                  rules={[{ required: true, message: '请输入每期金额' }]}
                >
                  <InputNumber
                    min={1}
                    precision={2}
                    style={{ width: '100%' }}
                    className="mono"
                    placeholder="每期金额"
                  />
                </Form.Item>
              </Col>
              <Col flex="32px">
                <Tooltip title="删除此行">
                  <Button
                    type="text"
                    icon={<MinusCircleOutlined />}
                    onClick={() => remove(field.name)}
                  />
                </Tooltip>
              </Col>
            </Row>
          ))}
          <Button
            type="dashed"
            block
            icon={<PlusOutlined />}
            onClick={() => add()}
          >
            添加附加费
          </Button>
        </>
      )}
    </Form.List>
  );
}
