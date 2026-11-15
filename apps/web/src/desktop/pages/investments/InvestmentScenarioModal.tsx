import { App, Collapse, Form, Input, Modal, Select, Switch } from 'antd';
import { useEffect } from 'react';
import type {
  CreateInvestmentScenarioDto,
  InvestmentScenarioDto,
} from '@rental-hub/api-client';
import {
  advancedInvestmentFields,
  investmentNumericFields,
  primaryInvestmentFields,
  type InvestmentNumericField,
} from '@rental-hub/investment-model';
import InvestmentNumericFields from './InvestmentNumericFields';

type InvestmentFormValues = {
  name: string;
  repayMethod: CreateInvestmentScenarioDto['repayMethod'];
  depositRefundable: boolean;
} & Record<InvestmentNumericField, number>;

const defaultValues: InvestmentFormValues = {
  name: '未命名项目',
  holdingYears: 5,
  rentFreeMonths: 0,
  deposit: 100000,
  transferFee: 0,
  renovationCost: 300000,
  otherCost: 20000,
  roomCount: 20,
  unitRent: 2500,
  occupancy: 90,
  revenueGrowth: 2,
  revenueGrowthStep: 1,
  otherIncome: 0,
  landlordRent: 400000,
  landlordGrowth: 2,
  landlordGrowthStep: 1,
  monthlyOpCost: 8000,
  opCostRate: 5,
  loanAmount: 0,
  loanRate: 4.9,
  loanYears: 5,
  repayMethod: '等额本息',
  exitPrice: 0,
  exitCostRate: 0,
  depositRefundable: true,
  discountRate: 8,
};

function valuesFromScenario(
  scenario: InvestmentScenarioDto | null,
): InvestmentFormValues {
  if (!scenario) return defaultValues;
  return {
    name: scenario.name,
    ...Object.fromEntries(
      investmentNumericFields.map(([field]) => [field, scenario[field]]),
    ),
    repayMethod: scenario.repayMethod,
    depositRefundable: scenario.depositRefundable,
  } as InvestmentFormValues;
}

/** Create an API payload from validated form values. */
function scenarioFromValues(values: InvestmentFormValues) {
  return {
    ...values,
    name: values.name.trim(),
  } satisfies CreateInvestmentScenarioDto;
}

/** Edit or create a scenario with the same inputs used by mobile. */
export default function InvestmentScenarioModal({
  open,
  scenario,
  saving,
  onCancel,
  onSubmit,
}: {
  open: boolean;
  scenario: InvestmentScenarioDto | null;
  saving: boolean;
  onCancel: () => void;
  onSubmit: (data: CreateInvestmentScenarioDto) => void;
}) {
  const { message } = App.useApp();
  const [form] = Form.useForm<InvestmentFormValues>();

  useEffect(() => {
    if (!open) return;
    form.setFieldsValue(valuesFromScenario(scenario));
  }, [form, open, scenario]);

  const handleFinish = (values: InvestmentFormValues) => {
    if (!values.name.trim()) {
      message.warning('请填写方案名称');
      return;
    }
    onSubmit(scenarioFromValues(values));
  };

  return (
    <Modal
      title={scenario ? '编辑测算方案' : '新建测算方案'}
      open={open}
      onCancel={onCancel}
      onOk={() => void form.submit()}
      confirmLoading={saving}
      okButtonProps={{ disabled: saving }}
      destroyOnHidden
      width={760}
    >
      <Form
        form={form}
        layout="vertical"
        preserve={false}
        initialValues={valuesFromScenario(scenario)}
        onFinish={handleFinish}
        disabled={saving}
      >
        <Form.Item
          name="name"
          label="方案名称"
          rules={[{ required: true, whitespace: true, max: 50 }]}
        >
          <Input maxLength={50} />
        </Form.Item>
        <div className="investment-form-grid">
          <InvestmentNumericFields fields={primaryInvestmentFields} />
        </div>
        <Collapse
          items={[
            {
              key: 'advanced',
              label: '更多测算参数（递增、融资与退出）',
              children: (
                <>
                  <div className="investment-form-grid">
                    <InvestmentNumericFields
                      fields={advancedInvestmentFields}
                    />
                  </div>
                  <Form.Item name="repayMethod" label="贷款还款方式">
                    <Select
                      options={[
                        { label: '等额本息', value: '等额本息' },
                        { label: '先息后本', value: '先息后本' },
                      ]}
                    />
                  </Form.Item>
                  <Form.Item
                    name="depositRefundable"
                    label="退出时退还押金"
                    valuePropName="checked"
                  >
                    <Switch />
                  </Form.Item>
                </>
              ),
            },
          ]}
        />
      </Form>
    </Modal>
  );
}
