import ActionButton from '../../components/ActionButton';
import { CheckOutline } from 'antd-mobile-icons';
import { Collapse, Form, Switch, Toast } from 'antd-mobile';
import { useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  useInvestmentsControllerCreate,
  useInvestmentsControllerGetById,
  useInvestmentsControllerUpdate,
  type CreateInvestmentScenarioDto,
  type InvestmentScenarioDto,
} from '@rental-hub/api-client';
import {
  advancedInvestmentFields,
  investmentNumericFields,
  primaryInvestmentFields,
  type InvestmentNumericField,
} from '@rental-hub/investment-model';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import AsyncContent from '../../components/AsyncContent';
import PageHeader from '../../components/PageHeader';
import { Input, Selector } from '../../components/FieldControls';
import { getErrorMessage } from '../../lib/format';
import layoutStyles from '../../styles/layout.module.css';
import InvestmentNumericFields from './InvestmentNumericFields';

type InvestmentFormValues = {
  name: string;
  repayMethod: string[];
  depositRefundable: boolean;
} & Record<InvestmentNumericField, string>;

const emptyValues: InvestmentFormValues = {
  name: '未命名项目',
  holdingYears: '5',
  rentFreeMonths: '0',
  deposit: '100000',
  transferFee: '0',
  renovationCost: '300000',
  otherCost: '20000',
  roomCount: '20',
  unitRent: '2500',
  occupancy: '90',
  revenueGrowth: '2',
  revenueGrowthStep: '1',
  otherIncome: '0',
  landlordRent: '400000',
  landlordGrowth: '2',
  landlordGrowthStep: '1',
  monthlyOpCost: '8000',
  opCostRate: '5',
  loanAmount: '0',
  loanRate: '4.9',
  loanYears: '5',
  repayMethod: ['等额本息'],
  exitPrice: '0',
  exitCostRate: '0',
  depositRefundable: true,
  discountRate: '8',
};

function valuesFromScenario(
  scenario: InvestmentScenarioDto | null,
): InvestmentFormValues {
  if (!scenario) return emptyValues;
  return {
    name: scenario.name,
    ...Object.fromEntries(
      investmentNumericFields.map(([field]) => [
        field,
        String(scenario[field]),
      ]),
    ),
    repayMethod: [scenario.repayMethod],
    depositRefundable: scenario.depositRefundable,
  } as InvestmentFormValues;
}

function buildScenario(
  values: InvestmentFormValues,
): CreateInvestmentScenarioDto {
  const numericValues = Object.fromEntries(
    investmentNumericFields.map(([field]) => [
      field,
      Number(values[field] || 0),
    ]),
  ) as Record<InvestmentNumericField, number>;
  return {
    name: values.name.trim(),
    ...numericValues,
    repayMethod: values
      .repayMethod[0] as CreateInvestmentScenarioDto['repayMethod'],
    depositRefundable: values.depositRefundable,
  };
}

/** 在独立页面录入完整测算参数，并按方案 ID 加载已有数据。 */
export default function InvestmentEditPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const canManage = hasPermission(user, 'investment:manage');
  const canEdit = canManage && (!id || hasPermission(user, 'investment:view'));
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const query = useInvestmentsControllerGetById(id ?? '', {
    query: { enabled: canEdit && Boolean(id) },
  });
  const editing = query.data?.data || null;
  const refresh = async () => {
    await queryClient.invalidateQueries();
    void navigate('/investments', { replace: true });
  };
  const onError = (error: unknown) =>
    Toast.show({ icon: 'fail', content: getErrorMessage(error) });
  const create = useInvestmentsControllerCreate({
    mutation: { onSuccess: refresh, onError },
  });
  const update = useInvestmentsControllerUpdate({
    mutation: { onSuccess: refresh, onError },
  });
  const pending = create.isPending || update.isPending;

  const submit = (values: InvestmentFormValues) => {
    if (pending) return;
    const data = buildScenario(values);
    if (id) update.mutate({ id, data });
    else create.mutate({ data });
  };

  return (
    <div className={layoutStyles.page}>
      <PageHeader
        title={id ? '编辑测算方案' : '新建测算方案'}
        back="/investments"
      />
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty={!canEdit || Boolean(id && !editing)}
        emptyDescription={
          canEdit ? '测算方案已不存在。' : '当前账号没有维护该测算方案的权限。'
        }
        onRetry={() => void query.refetch()}
      >
        <Form
          initialValues={valuesFromScenario(editing)}
          onFinish={submit}
          footer={
            <ActionButton
              icon={<CheckOutline />}
              block
              color="primary"
              type="submit"
              loading={pending}
              disabled={pending}
            >
              保存方案
            </ActionButton>
          }
        >
          <Form.Item
            name="name"
            label="方案名称"
            rules={[{ required: true }, { max: 50 }]}
          >
            <Input maxLength={50} />
          </Form.Item>
          <InvestmentNumericFields fields={primaryInvestmentFields} />
          <Collapse>
            <Collapse.Panel
              key="advanced"
              title="更多测算参数（递增、融资与退出）"
            >
              <InvestmentNumericFields fields={advancedInvestmentFields} />
              <Form.Item
                name="repayMethod"
                label="贷款还款方式"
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
                label="退出时退还押金"
                valuePropName="checked"
              >
                <Switch />
              </Form.Item>
            </Collapse.Panel>
          </Collapse>
        </Form>
      </AsyncContent>
    </div>
  );
}
