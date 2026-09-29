import { Card, Col, Form, Input, InputNumber, Row, Select, Switch } from 'antd';
import type { FormItemProps } from 'antd';
import type { ComponentProps } from 'react';

/** 金额输入：千分位展示（对齐小程序端金额录入体验） */
const moneyFormat = (value?: string | number) =>
  value === undefined || value === null || value === ''
    ? ''
    : String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const moneyParse = (display: string | undefined) =>
  display?.replace(/,/g, '') ?? '';

type InputNumberProps = ComponentProps<typeof InputNumber>;

/** antd Form 会向直接子组件注入 id / value / onChange，包装组件必须透传 */
function MoneyInput(props: InputNumberProps) {
  return (
    <InputNumber
      {...props}
      style={{ width: '100%' }}
      min={0}
      precision={2}
      formatter={moneyFormat}
      parser={moneyParse}
    />
  );
}

function NumberInput({
  precision = 2,
  ...rest
}: InputNumberProps & { precision?: number }) {
  return (
    <InputNumber {...rest} style={{ width: '100%' }} precision={precision} />
  );
}

function IntInput(props: InputNumberProps) {
  return <NumberInput {...props} precision={0} />;
}

function moneyRules(message = '请输入金额'): FormItemProps['rules'] {
  return [{ required: true, message }];
}

function numberRules(
  min: number,
  max: number,
  message: string,
): FormItemProps['rules'] {
  return [{ required: true, type: 'number', min, max, message }];
}

function intRules(
  min: number,
  max: number,
  message: string,
): FormItemProps['rules'] {
  return [{ required: true, type: 'integer', min, max, message }];
}

/**
 * 测算方案录入表单字段（6 个参数分区，单位标在标签里），配合父级 Form 使用。
 * 校验范围对齐小程序端 validate()：承包年限 1–30、免租期 0–11、出租率 0–100、递增周期 1–10。
 */
export default function ScenarioFormFields() {
  return (
    <>
      <Card title="基本信息" style={{ marginBottom: 16 }}>
        <Row gutter={16}>
          <Col xs={24} md={8}>
            <Form.Item
              name="name"
              label="项目名称"
              rules={[
                { required: true, whitespace: true, message: '请填写项目名称' },
              ]}
            >
              <Input placeholder="未命名项目" maxLength={50} />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item
              name="holdingYears"
              label="承包年限（年）"
              rules={intRules(1, 30, '承包年限须为 1–30')}
            >
              <IntInput />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item
              name="rentFreeMonths"
              label="免租期（月）"
              rules={intRules(0, 11, '免租期须为 0–11 个月')}
            >
              <IntInput />
            </Form.Item>
          </Col>
        </Row>
      </Card>

      <Card title="前期投入" style={{ marginBottom: 16 }}>
        <Row gutter={16}>
          <Col xs={24} md={6}>
            <Form.Item
              name="deposit"
              label="租赁押金（元）"
              rules={moneyRules()}
            >
              <MoneyInput />
            </Form.Item>
          </Col>
          <Col xs={24} md={6}>
            <Form.Item
              name="transferFee"
              label="承包/转让费（元）"
              rules={moneyRules()}
            >
              <MoneyInput />
            </Form.Item>
          </Col>
          <Col xs={24} md={6}>
            <Form.Item
              name="renovationCost"
              label="装修改造成本（元）"
              rules={moneyRules()}
            >
              <MoneyInput />
            </Form.Item>
          </Col>
          <Col xs={24} md={6}>
            <Form.Item
              name="otherCost"
              label="其他前期费用（元）"
              rules={moneyRules()}
            >
              <MoneyInput />
            </Form.Item>
          </Col>
        </Row>
      </Card>

      <Card title="收入假设" style={{ marginBottom: 16 }}>
        <Row gutter={16}>
          <Col xs={24} md={8}>
            <Form.Item
              name="roomCount"
              label="房间数（间）"
              rules={intRules(0, 10000, '房间数须为非负整数')}
            >
              <IntInput />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item
              name="unitRent"
              label="单间月租金（元/月）"
              rules={moneyRules()}
            >
              <MoneyInput />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item
              name="occupancy"
              label="平均出租率（%）"
              rules={numberRules(0, 100, '出租率须为 0–100%')}
            >
              <NumberInput />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item
              name="revenueGrowth"
              label="租金递增率（%）"
              rules={numberRules(0, 1000, '请输入非负递增率')}
            >
              <NumberInput />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item
              name="revenueGrowthStep"
              label="收入每 N 年递增一次（年）"
              rules={intRules(1, 10, '收入递增周期须为 1–10 年')}
            >
              <IntInput />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item
              name="otherIncome"
              label="其他月收入（元）"
              rules={moneyRules()}
            >
              <MoneyInput />
            </Form.Item>
          </Col>
        </Row>
      </Card>

      <Card title="成本假设" style={{ marginBottom: 16 }}>
        <Row gutter={16}>
          <Col xs={24} md={8}>
            <Form.Item
              name="landlordRent"
              label="年付承包租金（元/年）"
              rules={moneyRules()}
            >
              <MoneyInput />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item
              name="landlordGrowth"
              label="承包租金递增率（%）"
              rules={numberRules(0, 1000, '请输入非负递增率')}
            >
              <NumberInput />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item
              name="landlordGrowthStep"
              label="承包租金每 N 年递增一次（年）"
              rules={intRules(1, 10, '承包租金递增周期须为 1–10 年')}
            >
              <IntInput />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item
              name="monthlyOpCost"
              label="月运营固定成本（元/月）"
              rules={moneyRules()}
            >
              <MoneyInput />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item
              name="opCostRate"
              label="运营成本率（%，占收入）"
              rules={numberRules(0, 100, '运营成本率须为 0–100%')}
            >
              <NumberInput />
            </Form.Item>
          </Col>
        </Row>
      </Card>

      <Card title="融资（可选）" style={{ marginBottom: 16 }}>
        <Row gutter={16}>
          <Col xs={24} md={6}>
            <Form.Item
              name="loanAmount"
              label="贷款金额（元，0 表示无贷款）"
              rules={moneyRules('请输入贷款金额，0 表示无贷款')}
            >
              <MoneyInput />
            </Form.Item>
          </Col>
          <Col xs={24} md={6}>
            <Form.Item
              name="loanRate"
              label="贷款年利率（%）"
              rules={numberRules(0, 100, '请输入非负利率')}
            >
              <NumberInput />
            </Form.Item>
          </Col>
          <Col xs={24} md={6}>
            <Form.Item
              name="loanYears"
              label="贷款期限（年）"
              rules={intRules(0, 30, '贷款期限须为 0–30 年')}
            >
              <IntInput />
            </Form.Item>
          </Col>
          <Col xs={24} md={6}>
            <Form.Item
              name="repayMethod"
              label="还款方式"
              rules={[{ required: true, message: '请选择还款方式' }]}
            >
              <Select
                options={[
                  { value: '等额本息', label: '等额本息' },
                  { value: '先息后本', label: '先息后本' },
                ]}
              />
            </Form.Item>
          </Col>
        </Row>
      </Card>

      <Card title="退出与折现" style={{ marginBottom: 16 }}>
        <Row gutter={16}>
          <Col xs={24} md={6}>
            <Form.Item
              name="exitPrice"
              label="期末转售/变现收入（元）"
              rules={moneyRules()}
            >
              <MoneyInput />
            </Form.Item>
          </Col>
          <Col xs={24} md={6}>
            <Form.Item
              name="exitCostRate"
              label="变现税费率（%）"
              rules={numberRules(0, 100, '变现税费率须为 0–100%')}
            >
              <NumberInput />
            </Form.Item>
          </Col>
          <Col xs={24} md={6}>
            <Form.Item
              name="discountRate"
              label="折现率（%）"
              rules={numberRules(0, 100, '折现率须为 0–100%')}
            >
              <NumberInput />
            </Form.Item>
          </Col>
          <Col xs={24} md={6}>
            <Form.Item
              name="depositRefundable"
              label="押金可退"
              valuePropName="checked"
            >
              <Switch />
            </Form.Item>
          </Col>
        </Row>
      </Card>
    </>
  );
}
