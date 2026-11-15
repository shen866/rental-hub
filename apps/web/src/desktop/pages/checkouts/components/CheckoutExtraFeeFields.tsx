import { Button, Form, Input, InputNumber, Space } from 'antd';

/** 卫生费等退租费用逐项录入，保留独立明细。 */
export default function CheckoutExtraFeeFields() {
  return (
    <>
      <Form.Item
        name="returnedKeyCount"
        label="实际归还钥匙（把）"
        extra="填写本次实际退还数量，未退填 0"
      >
        <InputNumber min={0} precision={0} />
      </Form.Item>
      <Form.Item
        name="keyRefundAmount"
        label="本次退还钥匙押金（元）"
        extra="填写实际退还总额，未退部分在本次结算中扣除"
      >
        <InputNumber min={0} precision={2} placeholder="可填 0" />
      </Form.Item>
      <Form.List name="extraFees">
        {(fields, { add, remove }) => (
          <>
            {fields.map((field) => (
              <Space key={field.key} align="baseline" wrap>
                <Form.Item
                  name={[field.name, 'name']}
                  label="费用名称"
                  rules={[{ required: true, whitespace: true }]}
                >
                  <Input placeholder="如卫生费" maxLength={50} />
                </Form.Item>
                <Form.Item
                  name={[field.name, 'amount']}
                  label="金额（元）"
                  rules={[{ required: true }]}
                >
                  <InputNumber min={0.01} precision={2} />
                </Form.Item>
                <Form.Item name={[field.name, 'note']} label="说明">
                  <Input maxLength={500} />
                </Form.Item>
                <Button danger onClick={() => remove(field.name)}>
                  删除
                </Button>
              </Space>
            ))}
            <Form.Item>
              <Button onClick={() => add()}>添加卫生费等费用</Button>
            </Form.Item>
          </>
        )}
      </Form.List>
    </>
  );
}
