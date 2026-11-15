import { Button, Collapse, Popup, Selector } from 'antd-mobile';
import type { InvestmentScenarioDto } from '@rental-hub/api-client';
import { useEffect, useState } from 'react';
import Section from '../../components/Section';
import { buildModel } from '../../lib/investment/calc';
import { scenarioToInputs } from '../../lib/investment/scenario';
import {
  formatInvestmentMoney,
  investmentComparisonMetrics,
} from '../../lib/investment/summary';

/** 两个测算方案的核心指标对比。 */
export default function InvestmentComparePopup({
  scenarios,
  visible,
  onClose,
}: {
  scenarios: InvestmentScenarioDto[];
  visible: boolean;
  onClose: () => void;
}) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  useEffect(() => {
    if (visible) setSelectedIds([]);
  }, [visible]);

  const selected = selectedIds
    .map((id) => scenarios.find((scenario) => scenario.id === id))
    .filter((scenario): scenario is InvestmentScenarioDto => Boolean(scenario));
  const [scenarioA, scenarioB] = selected;
  const modelA = scenarioA ? buildModel(scenarioToInputs(scenarioA)) : null;
  const modelB = scenarioB ? buildModel(scenarioToInputs(scenarioB)) : null;
  const summaryB = modelB ? investmentComparisonMetrics(modelB) : [];
  const rows =
    modelA && modelB
      ? investmentComparisonMetrics(modelA).map((item, index) => ({
          label: item.label,
          valueA: item.value,
          valueB: summaryB[index]?.value ?? '—',
        }))
      : [];
  const cashflowRows =
    modelA && modelB
      ? Array.from(
          {
            length: Math.max(modelA.cashflows.length, modelB.cashflows.length),
          },
          (_, index) => ({
            year: index + 1,
            cumulativeA: modelA.cashflows[index]?.cumulative,
            cumulativeB: modelB.cashflows[index]?.cumulative,
          }),
        )
      : [];

  return (
    <Popup
      visible={visible}
      onClose={onClose}
      onMaskClick={onClose}
      bodyClassName="bottom-sheet-body"
      showCloseButton
      destroyOnClose
    >
      <div className="form-popup">
        <h2 className="popup-title">对比测算方案</h2>
        <Selector
          className="mobile-selector"
          multiple
          columns={1}
          value={selectedIds}
          options={scenarios.map((scenario) => ({
            label: scenario.name,
            value: scenario.id,
            disabled:
              selectedIds.length >= 2 && !selectedIds.includes(scenario.id),
          }))}
          onChange={(ids) => setSelectedIds(ids.slice(-2))}
        />
        {selectedIds.length !== 2 ? (
          <p className="empty-hint">选择两个方案进行对比。</p>
        ) : (
          <>
            <Section title="指标对比">
              <div className="record-list">
                {rows.map((row) => (
                  <article className="record-row" key={row.label}>
                    <strong>{row.label}</strong>
                    <div className="record-row-description">
                      {scenarioA?.name}：{row.valueA}
                    </div>
                    <div className="record-row-description">
                      {scenarioB?.name}：{row.valueB}
                    </div>
                  </article>
                ))}
              </div>
            </Section>
            <Collapse>
              <Collapse.Panel key="cashflow" title="年度累计现金流对比">
                <div className="record-list">
                  {cashflowRows.map((row) => (
                    <article className="record-row" key={row.year}>
                      <strong>第 {row.year} 年</strong>
                      <div className="record-row-description">
                        {scenarioA?.name}：
                        {row.cumulativeA === undefined
                          ? '—'
                          : formatInvestmentMoney(row.cumulativeA)}
                      </div>
                      <div className="record-row-description">
                        {scenarioB?.name}：
                        {row.cumulativeB === undefined
                          ? '—'
                          : formatInvestmentMoney(row.cumulativeB)}
                      </div>
                    </article>
                  ))}
                </div>
              </Collapse.Panel>
            </Collapse>
            <Button block onClick={onClose}>
              完成
            </Button>
          </>
        )}
      </div>
    </Popup>
  );
}
