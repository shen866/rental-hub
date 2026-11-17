import { Popup } from 'antd-mobile';
import type { InvestmentScenarioDto } from '@rental-hub/api-client';
import DescriptionList from '../../components/DescriptionList';
import Section from '../../components/Section';
import { formatMoney } from '../../lib/format';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';
import recordStyles from '../../styles/record.module.css';
import {
  buildModel,
  formatInvestmentMoney,
  investmentDetailedMetrics,
  scenarioToInputs,
} from '@rental-hub/investment-model';

/** 投资测算结果与年度现金流明细。 */
export default function InvestmentDetailPopup({
  scenario,
  visible,
  onClose,
}: {
  scenario: InvestmentScenarioDto | null;
  visible: boolean;
  onClose: () => void;
}) {
  const model = scenario ? buildModel(scenarioToInputs(scenario)) : null;
  const metrics = model ? investmentDetailedMetrics(model) : [];

  return (
    <Popup
      visible={visible && Boolean(scenario)}
      onClose={onClose}
      onMaskClick={onClose}
      bodyClassName={`${popupStyles.bottomSheetBody}`}
      showCloseButton
      destroyOnClose
    >
      {scenario && model && (
        <div className={`${popupStyles.formPopup} ${popupStyles.detailLists}`}>
          <h2
            className={`${popupStyles.popupTitle} ${popupStyles.singleLineTitle}`}
          >
            {scenario.name} · 测算结果
          </h2>
          <Section title="投资概览">
            <DescriptionList
              items={[
                { label: '总投入', value: formatMoney(model.totalInvest) },
                { label: '自有资金', value: formatMoney(model.equity) },
                {
                  label: '退出剩余本金',
                  value: formatMoney(model.balanceRemaining),
                },
                { label: '首年收入', value: formatMoney(model.year1.revenue) },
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
        </div>
      )}
    </Popup>
  );
}
