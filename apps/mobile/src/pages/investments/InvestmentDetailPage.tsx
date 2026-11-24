import { useParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import AsyncContent from '../../components/AsyncContent';
import PageHeader from '../../components/PageHeader';
import { useInvestmentsControllerGetById } from '@rental-hub/api-client';
import DescriptionList from '../../components/DescriptionList';
import Section from '../../components/Section';
import { formatMoney } from '../../lib/format';
import layoutStyles from '../../styles/layout.module.css';
import recordStyles from '../../styles/record.module.css';
import {
  buildModel,
  formatInvestmentMoney,
  investmentDetailedMetrics,
  scenarioToInputs,
} from '@rental-hub/investment-model';

/** 投资测算结果与年度现金流明细。 */
export default function InvestmentDetailPage() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const canView = hasPermission(user, 'investment:view');
  const query = useInvestmentsControllerGetById(id, {
    query: { enabled: canView },
  });
  const scenario = query.data?.data || undefined;
  const model = scenario ? buildModel(scenarioToInputs(scenario)) : null;
  const metrics = model ? investmentDetailedMetrics(model) : [];

  return (
    <div className={layoutStyles.page}>
      <PageHeader title={scenario?.name ?? '测算结果'} back="/investments" />
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty={!scenario}
        emptyDescription="方案不存在或当前账号没有查看权限。"
        onRetry={() => void query.refetch()}
      >
        {model && (
          <>
            <Section title="投资概览">
              <DescriptionList
                items={[
                  { label: '总投入', value: formatMoney(model.totalInvest) },
                  { label: '自有资金', value: formatMoney(model.equity) },
                  {
                    label: '退出剩余本金',
                    value: formatMoney(model.balanceRemaining),
                  },
                  {
                    label: '首年收入',
                    value: formatMoney(model.year1.revenue),
                  },
                  { label: '首年 NOI', value: formatMoney(model.year1.noi) },
                ]}
              />
            </Section>
            <Section title="收益指标">
              <DescriptionList items={metrics} />
            </Section>
            <details>
              <summary
                className={`${layoutStyles.detailListToolbar} ${layoutStyles.detailListSummary}`}
              >
                年度现金流明细
              </summary>
              <div className={recordStyles.recordList}>
                {model.cashflows.map((row) => (
                  <article className={recordStyles.recordRow} key={row.year}>
                    <div className={recordStyles.recordRowMain}>
                      <strong>第 {row.year} 年</strong>
                      <span>净现金流 {formatInvestmentMoney(row.netCF)}</span>
                    </div>
                    <div className={recordStyles.recordRowDescription}>
                      收入 {formatInvestmentMoney(row.revenue)} · 承包租金{' '}
                      {formatInvestmentMoney(row.landlordRent)} · 运营成本{' '}
                      {formatInvestmentMoney(row.opCost)}
                    </div>
                    <div className={recordStyles.recordRowDescription}>
                      NOI {formatInvestmentMoney(row.noi)} · 还本付息{' '}
                      {formatInvestmentMoney(row.debtService)} · 累计{' '}
                      {formatInvestmentMoney(row.cumulative)}
                    </div>
                  </article>
                ))}
              </div>
            </details>
          </>
        )}
      </AsyncContent>
    </div>
  );
}
