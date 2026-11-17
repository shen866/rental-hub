import useCardList from '../../hooks/useCardList';
import CardListLoader from '../../components/CardListLoader';
import { Button, Collapse, Form, Popup, Switch, Toast } from 'antd-mobile';
import { Input, SearchBar, Selector } from '../../components/FieldControls';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  useInvestmentsControllerCreate,
  investmentsControllerList,
  getInvestmentsControllerListQueryKey,
  useInvestmentsControllerRemove,
  useInvestmentsControllerUpdate,
  type CreateInvestmentScenarioDto,
  type InvestmentScenarioDto,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import InvestmentCard from './InvestmentCard';
import { getErrorMessage } from '../../lib/format';
import {
  advancedInvestmentFields,
  investmentNumericFields,
  primaryInvestmentFields,
  type InvestmentNumericField,
} from '@rental-hub/investment-model';
import InvestmentDetailPopup from '../investments/InvestmentDetailPopup';
import InvestmentComparePopup from '../investments/InvestmentComparePopup';
import InvestmentNumericFields from '../investments/InvestmentNumericFields';
import layoutStyles from '../../styles/layout.module.css';
import metricStyles from '../../styles/metric.module.css';
import popupStyles from '../../styles/popup.module.css';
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

/** 展示并维护投资测算方案。 */
export default function InvestmentPanel({
  canView,
  canManage,
}: {
  canView: boolean;
  canManage: boolean;
}) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<InvestmentScenarioDto | null>(null);
  const [visible, setVisible] = useState(false);
  const [detailScenario, setDetailScenario] =
    useState<InvestmentScenarioDto | null>(null);
  const [compareVisible, setCompareVisible] = useState(false);
  const [keyword, setKeyword] = useState('');
  const query = useCardList(
    investmentsControllerList,
    getInvestmentsControllerListQueryKey,
    { keyword: keyword || undefined, pageSize: 20 },
    { query: { enabled: canView } },
  );
  const scenarios = query.data?.data.items ?? [];
  const total = query.data?.data.total ?? 0;
  const onError = (error: unknown) =>
    Toast.show({ icon: 'fail', content: getErrorMessage(error) });
  const refresh = async () => {
    setVisible(false);
    setEditing(null);
    await queryClient.invalidateQueries();
  };
  const create = useInvestmentsControllerCreate({
    mutation: {
      onSuccess: refresh,
      onError,
    },
  });
  const update = useInvestmentsControllerUpdate({
    mutation: {
      onSuccess: refresh,
      onError,
    },
  });
  const remove = useInvestmentsControllerRemove({
    mutation: {
      onSuccess: () => void query.refetch(),
      onError,
    },
  });
  const submit = (values: InvestmentFormValues) => {
    const data = buildScenario(values);
    if (editing) update.mutate({ id: editing.id, data });
    else create.mutate({ data });
  };

  if (!canView && !canManage) return null;

  return (
    <>
      <div className={layoutStyles.listContent}>
        <div className={layoutStyles.pageTitle}>
          <strong>投资测算</strong>
          <div className={layoutStyles.inlineActions}>
            {canView && (
              <span className={metricStyles.metricLabel}>
                共 {total} 个方案
              </span>
            )}
            {canManage && (
              <Button
                size="small"
                color="primary"
                onClick={() => {
                  setEditing(null);
                  setVisible(true);
                }}
              >
                新建方案
              </Button>
            )}
            {canView && scenarios.length > 1 && (
              <Button size="small" onClick={() => setCompareVisible(true)}>
                方案对比
              </Button>
            )}
          </div>
        </div>
        {canView ? (
          <>
            <SearchBar
              placeholder="搜索方案名称"
              value={keyword}
              onChange={(value) => {
                setKeyword(value);
              }}
            />
            <AsyncContent
              loading={query.isLoading}
              error={query.isFetchNextPageError ? null : query.error}
              empty={!scenarios.length}
              onRetry={() => void query.refetch()}
            >
              <div className={layoutStyles.entityList}>
                {scenarios.map((item) => (
                  <InvestmentCard
                    key={item.id}
                    scenario={item}
                    canManage={canManage}
                    onOpen={() => setDetailScenario(item)}
                    onEdit={() => {
                      setEditing(item);
                      setVisible(true);
                    }}
                    onDelete={() => remove.mutate({ id: item.id })}
                  />
                ))}
              </div>
            </AsyncContent>
            <CardListLoader query={query} />
          </>
        ) : (
          <p className={layoutStyles.emptyHint}>
            当前账号可创建测算方案，但没有查看已有方案的权限。
          </p>
        )}
      </div>
      <Popup
        visible={visible}
        onClose={() => setVisible(false)}
        onMaskClick={() => setVisible(false)}
        bodyClassName={`${popupStyles.bottomSheetBody}`}
        showCloseButton
        destroyOnClose
      >
        <div className={popupStyles.formPopup}>
          <h2 className={popupStyles.popupTitle}>
            {editing ? '编辑测算方案' : '新建测算方案'}
          </h2>
          <Form
            key={editing?.id ?? 'new'}
            initialValues={valuesFromScenario(editing)}
            onFinish={submit}
            footer={
              <Button
                block
                color="primary"
                type="submit"
                loading={create.isPending || update.isPending}
                disabled={create.isPending || update.isPending}
              >
                保存方案
              </Button>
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
        </div>
      </Popup>
      <InvestmentDetailPopup
        scenario={detailScenario}
        visible={detailScenario !== null}
        onClose={() => setDetailScenario(null)}
      />
      <InvestmentComparePopup
        scenarios={scenarios}
        visible={compareVisible}
        onClose={() => setCompareVisible(false)}
      />
    </>
  );
}
