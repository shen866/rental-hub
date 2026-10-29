import { Col, Form, Input, InputNumber, Row, Select, Typography } from 'antd';
import {
  readingRegressionWarning,
  type MeterTransitionFormKind,
} from '../lib/meter-reading';

/** 读数衔接种类：默认正常抄表，换表/回零需补充衔接信息 */
const TRANSITION_KIND_OPTIONS = [
  { value: 'NORMAL', label: '正常抄表' },
  { value: 'REPLACEMENT', label: '换表' },
  { value: 'RESET', label: '回零' },
];

interface MeterReadingFieldsProps {
  /** 表单字段前缀：water → waterValue + waterTransition，power 同理 */
  meter: 'water' | 'power';
  /** 表计名称：水表 / 电表 */
  label: string;
  /** 上次读数（仅用于回归提示与说明文案，不回填输入框） */
  lastValue?: number | null;
  /** 下期已登记读数（正常抄表时本期不得大于它；换表/回零不校验） */
  nextValue?: number | null;
}

/**
 * 单个表计的录入行：本期读数与读数衔接（正常抄表/换表/回零）并排一行；
 * 选择换表/回零时展开旧表终值、新表起值与原因。
 */
export function MeterReadingFields({
  meter,
  label,
  lastValue,
  nextValue,
}: MeterReadingFieldsProps) {
  const form = Form.useFormInstance();
  const kind = Form.useWatch([`${meter}Transition`, 'kind'], form) as
    MeterTransitionFormKind | undefined;
  return (
    <>
      <Form.Item
        label={`${label}读数衔接`}
        required
        style={{ marginBottom: 0 }}
      >
        <Row gutter={8}>
          <Col span={10}>
            <Form.Item
              name={[`${meter}Transition`, 'kind']}
              style={{ marginBottom: 8 }}
            >
              <Select options={TRANSITION_KIND_OPTIONS} />
            </Form.Item>
          </Col>
          <Col span={14}>
            <Form.Item
              name={`${meter}Value`}
              rules={[
                { required: true, message: `请输入${label}读数` },
                readingRegressionWarning(label, lastValue),
                {
                  validator: (_, value: number | undefined) => {
                    // 换表/回零后的表盘值与下期不连续，交由衔接字段校验
                    if (
                      value === undefined ||
                      nextValue == null ||
                      (kind && kind !== 'NORMAL')
                    )
                      return Promise.resolve();
                    return value > nextValue
                      ? Promise.reject(
                          new Error(
                            `不能大于下期已登记读数 ${nextValue}，如确需录入请先更正下期读数`,
                          ),
                        )
                      : Promise.resolve();
                  },
                },
              ]}
              style={{ marginBottom: 8 }}
            >
              <InputNumber min={0} precision={2} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
        </Row>
      </Form.Item>
      {kind === 'REPLACEMENT' || kind === 'RESET' ? (
        <>
          <Typography.Paragraph type="secondary">
            本次读数填写新表或回零后的表盘值。用量为旧表剩余用量加新表用量；回零终值填写回零边界，例如满
            10000 回零时填 10000。
          </Typography.Paragraph>
          <Form.Item
            name={[`${meter}Transition`, 'oldFinalValue']}
            label="旧表终值 / 回零边界"
            preserve={false}
            rules={[{ required: true, message: '请输入旧表终值或回零边界' }]}
          >
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name={[`${meter}Transition`, 'newInitialValue']}
            label="新表起值（回零填 0）"
            preserve={false}
            rules={[{ required: true, message: '请输入新表起值' }]}
          >
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name={[`${meter}Transition`, 'reason']}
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
