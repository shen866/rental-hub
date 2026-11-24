import ActionButton from '../../components/ActionButton';
import { CheckOutline } from 'antd-mobile-icons';
import EntityPicker from '../../components/EntityPicker';
import { Collapse, Popup } from 'antd-mobile';
import type { InvestmentScenarioDto } from '@rental-hub/api-client';
import { useEffect, useState } from 'react';
import Section from '../../components/Section';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';
import recordStyles from '../../styles/record.module.css';
import {
  buildModel,
  formatInvestmentMoney,
  investmentComparisonMetrics,
  scenarioToInputs,
} from '@rental-hub/investment-model';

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
      bodyClassName={`${popupStyles.bottomSheetBody}`}
      showCloseButton
      destroyOnClose
    >
      <div className={popupStyles.formPopup}>
        <h2 className={popupStyles.popupTitle}>对比测算方案</h2>
        <EntityPicker
          multiple
          title="选择两个测算方案"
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
          <p className={layoutStyles.emptyHint}>选择两个方案进行对比。</p>
        ) : (
          <>
            <Section title="指标对比">
              <div className={recordStyles.recordList}>
                {rows.map((row) => (
                  <article className={recordStyles.recordRow} key={row.label}>
                    <strong>{row.label}</strong>
                    <div className={recordStyles.recordRowDescription}>
                      {scenarioA?.name}：{row.valueA}
                    </div>
                    <div className={recordStyles.recordRowDescription}>
                      {scenarioB?.name}：{row.valueB}
                    </div>
                  </article>
                ))}
              </div>
            </Section>
            <Collapse>
              <Collapse.Panel key="cashflow" title="年度累计现金流对比">
                <div className={recordStyles.recordList}>
                  {cashflowRows.map((row) => (
                    <article className={recordStyles.recordRow} key={row.year}>
                      <strong>第 {row.year} 年</strong>
                      <div className={recordStyles.recordRowDescription}>
                        {scenarioA?.name}：
                        {row.cumulativeA === undefined
                          ? '—'
                          : formatInvestmentMoney(row.cumulativeA)}
                      </div>
                      <div className={recordStyles.recordRowDescription}>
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
            <ActionButton icon={<CheckOutline />} block onClick={onClose}>
              完成
            </ActionButton>
          </>
        )}
      </div>
    </Popup>
  );
}
