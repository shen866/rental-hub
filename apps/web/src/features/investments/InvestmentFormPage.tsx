import { Button, Form, Input, Selector, Switch, Toast } from 'antd-mobile';
import { useNavigate, useParams } from 'react-router-dom';
import {
  useInvestmentsControllerCreate,
  useInvestmentsControllerGetById,
  useInvestmentsControllerUpdate,
} from '@rental-hub/api-client';
import { DetailHeader, ListState } from '../../components/UI';
import NumberInput from '../../components/NumberInput';
import { errorMessage } from '../../lib/format';
import {
  FORM_DEFAULT_VALUES,
  scenarioToFormValues,
  type ScenarioFormValues,
} from '../../lib/investment/defaults';

const numericFields: {
  key: keyof ScenarioFormValues;
  label: string;
  min?: number;
  max?: number;
  digits?: number;
}[] = [
  { key: 'holdingYears', label: '承包年限（年）', min: 1, max: 30, digits: 0 },
  { key: 'rentFreeMonths', label: '免租期（月）', min: 0, max: 11, digits: 0 },
  { key: 'deposit', label: '租赁押金', min: 0 },
  { key: 'transferFee', label: '承包/转让费', min: 0 },
  { key: 'renovationCost', label: '装修改造成本', min: 0 },
  { key: 'otherCost', label: '其他前期费用', min: 0 },
  { key: 'roomCount', label: '房间数', min: 0, digits: 0 },
  { key: 'unitRent', label: '单间月租金', min: 0 },
  { key: 'occupancy', label: '平均出租率（%）', min: 0, max: 100 },
  { key: 'revenueGrowth', label: '租金递增率（%）', min: 0 },
  {
    key: 'revenueGrowthStep',
    label: '收入每 N 年递增',
    min: 1,
    max: 10,
    digits: 0,
  },
  { key: 'otherIncome', label: '其他月收入', min: 0 },
  { key: 'landlordRent', label: '年付承包租金', min: 0 },
  { key: 'landlordGrowth', label: '承包租金递增率（%）', min: 0 },
  {
    key: 'landlordGrowthStep',
    label: '承包租金每 N 年递增',
    min: 1,
    max: 10,
    digits: 0,
  },
  { key: 'monthlyOpCost', label: '月运营固定成本', min: 0 },
  { key: 'opCostRate', label: '运营成本率（%）', min: 0 },
  { key: 'loanAmount', label: '贷款金额', min: 0 },
  { key: 'loanRate', label: '贷款年利率（%）', min: 0 },
  { key: 'loanYears', label: '贷款期限（年）', min: 0, digits: 0 },
  { key: 'exitPrice', label: '期末变现收入', min: 0 },
  { key: 'exitCostRate', label: '变现税费率（%）', min: 0 },
  { key: 'discountRate', label: '折现率（%）', min: 0 },
];

/** 新建或编辑完整测算输入，保存后以服务端方案 ID 打开结果。 */
export default function InvestmentFormPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [form] = Form.useForm<ScenarioFormValues>();
  const editing = !!id;
  const query = useInvestmentsControllerGetById(id, {
    query: { enabled: editing },
  });
  const create = useInvestmentsControllerCreate({
    mutation: {
      onSuccess(response) {
        Toast.show('方案已创建');
        void navigate(`/investments/${response.data.id}`);
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const update = useInvestmentsControllerUpdate({
    mutation: {
      onSuccess() {
        Toast.show('方案已保存');
        void navigate(`/investments/${id}`);
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const scenario = query.data?.data;
  if (editing && !scenario)
    return (
      <div className="page">
        <DetailHeader title="编辑测算方案" />
        <ListState
          loading={query.isLoading}
          error={query.error}
          empty={!query.isLoading}
          onRetry={() => void query.refetch()}
        />
      </div>
    );
  return (
    <div className="page detail-page">
      <DetailHeader title={editing ? '编辑测算方案' : '新建测算方案'} />
      <Form
        form={form}
        layout="vertical"
        initialValues={
          scenario ? scenarioToFormValues(scenario) : FORM_DEFAULT_VALUES
        }
        onFinish={(values: ScenarioFormValues) => {
          if (editing) update.mutate({ id, data: values });
          else create.mutate({ data: values });
        }}
        onFinishFailed={() => Toast.show('表单校验未通过，请检查必填项与格式')}
      >
        <Form.Item
          name="name"
          label="方案名称"
          rules={[{ required: true, whitespace: true }]}
        >
          <Input maxLength={50} />
        </Form.Item>
        {numericFields.map((field) => (
          <Form.Item
            key={field.key}
            name={field.key}
            label={field.label}
            rules={[{ required: true }]}
          >
            <NumberInput
              min={field.min}
              max={field.max}
              digits={field.digits}
            />
          </Form.Item>
        ))}
        <Form.Item
          name="repayMethod"
          label="还款方式"
          rules={[{ required: true }]}
        >
          <Selector
            options={[
              { label: '等额本息', value: '等额本息' },
              { label: '先息后本', value: '先息后本' },
            ]}
          />
        </Form.Item>
        <Form.Item
          name="depositRefundable"
          label="押金退出时可退"
          valuePropName="checked"
        >
          <Switch />
        </Form.Item>
        <Button
          block
          color="primary"
          loading={create.isPending || update.isPending}
          onClick={() => form.submit()}
        >
          保存并查看
        </Button>
      </Form>
    </div>
  );
}
