import { Collapse, Popup } from 'antd-mobile';
import type { InvestmentScenarioDto } from '@rental-hub/api-client';
import DescriptionList from '../../components/DescriptionList';
import Section from '../../components/Section';
import { formatMoney } from '../../lib/format';
import { buildModel } from '../../lib/investment/calc';
import { scenarioToInputs } from '../../lib/investment/scenario';
import {
  formatInvestmentMoney,
  investmentDetailedMetrics,
} from '../../lib/investment/summary';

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
      bodyClassName="bottom-sheet-body"
      showCloseButton
      destroyOnClose
    >
      {scenario && model && (
        <div className="form-popup">
          <h2 className="popup-title">{scenario.name} · 测算结果</h2>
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
          <Collapse>
            <Collapse.Panel key="cashflow" title="年度现金流明细">
              <div className="record-list">
                {model.cashflows.map((row) => (
                  <article className="record-row" key={row.year}>
                    <div className="record-row-main">
                      <strong>第 {row.year} 年</strong>
                      <span>净现金流 {formatInvestmentMoney(row.netCF)}</span>
                    </div>
                    <div className="record-row-description">
                      收入 {formatInvestmentMoney(row.revenue)} · 承包租金{' '}
                      {formatInvestmentMoney(row.landlordRent)} · 运营成本{' '}
                      {formatInvestmentMoney(row.opCost)}
                    </div>
                    <div className="record-row-description">
                      NOI {formatInvestmentMoney(row.noi)} · 还本付息{' '}
                      {formatInvestmentMoney(row.debtService)} · 累计{' '}
                      {formatInvestmentMoney(row.cumulative)}
                    </div>
                  </article>
                ))}
              </div>
            </Collapse.Panel>
          </Collapse>
        </div>
      )}
    </Popup>
  );
}
