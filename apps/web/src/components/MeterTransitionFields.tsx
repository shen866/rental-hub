import { Form, Input, InputNumber, Select, Typography } from 'antd';

/** 水电共用的换表/回零登记字段，保持正常抄表输入简洁。 */
export function MeterTransitionFields({
  name,
  label,
}: {
  name: 'waterTransition' | 'powerTransition';
  label: string;
}) {
  const form = Form.useFormInstance();
  const kind = Form.useWatch([name, 'kind'], form) as string | undefined;
  return (
    <>
      <Form.Item name={[name, 'kind']} label={`${label}读数衔接`}>
        <Select
          allowClear
          placeholder="正常抄表"
          options={[
            { value: 'REPLACEMENT', label: '换表' },
            { value: 'RESET', label: '回零' },
          ]}
        />
      </Form.Item>
      {kind ? (
        <>
          <Typography.Paragraph type="secondary">
            本次读数填写新表或回零后的表盘值。用量为旧表剩余用量加新表用量；回零终值填写回零边界，例如满
            10000 回零时填 10000。
          </Typography.Paragraph>
          <Form.Item
            name={[name, 'oldFinalValue']}
            label="旧表终值 / 回零边界"
            preserve={false}
            rules={[{ required: true, message: '请输入旧表终值或回零边界' }]}
          >
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name={[name, 'newInitialValue']}
            label="新表起值（回零填 0）"
            preserve={false}
            rules={[{ required: true, message: '请输入新表起值' }]}
          >
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name={[name, 'reason']}
            label="换表 / 回零原因"
            preserve={false}
            rules={[
              { required: true, whitespace: true, message: '请填写原因' },
            ]}
          >
            <Input maxLength={500} />
          </Form.Item>
        </>
      ) : null}
    </>
  );
}
