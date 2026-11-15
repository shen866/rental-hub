import { Collapse, Descriptions, Modal, Select, Table } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import type { InvestmentScenarioDto } from '@rental-hub/api-client';
import {
  buildModel,
  formatInvestmentMoney,
  investmentComparisonMetrics,
  scenarioToInputs,
} from '@rental-hub/investment-model';

/** Compare two saved scenarios and their cumulative cash flows. */
export default function InvestmentCompareModal({
  open,
  scenarios,
  onClose,
}: {
  open: boolean;
  scenarios: InvestmentScenarioDto[];
  onClose: () => void;
}) {
  const [firstId, setFirstId] = useState<string>();
  const [secondId, setSecondId] = useState<string>();

  useEffect(() => {
    if (open) {
      setFirstId(undefined);
      setSecondId(undefined);
    }
  }, [open]);

  const first = scenarios.find((scenario) => scenario.id === firstId);
  const second = scenarios.find((scenario) => scenario.id === secondId);
  const firstModel = useMemo(
    () => (first ? buildModel(scenarioToInputs(first)) : null),
    [first],
  );
  const secondModel = useMemo(
    () => (second ? buildModel(scenarioToInputs(second)) : null),
    [second],
  );
  const metrics = useMemo(() => {
    if (!firstModel || !secondModel) return [];
    const firstMetrics = investmentComparisonMetrics(firstModel);
    const secondMetrics = investmentComparisonMetrics(secondModel);
    return firstMetrics.map((item, index) => ({
      key: item.label,
      label: item.label,
      first: item.value,
      second: secondMetrics[index]?.value ?? '—',
    }));
  }, [firstModel, secondModel]);
  const cashflows = useMemo(() => {
    if (!firstModel || !secondModel) return [];
    return Array.from(
      {
        length: Math.max(
          firstModel.cashflows.length,
          secondModel.cashflows.length,
        ),
      },
      (_, index) => ({
        year: index + 1,
        first: firstModel.cashflows[index]?.cumulative,
        second: secondModel.cashflows[index]?.cumulative,
      }),
    );
  }, [firstModel, secondModel]);
  const options = scenarios.map((scenario) => ({
    label: scenario.name,
    value: scenario.id,
  }));

  return (
    <Modal
      title="对比测算方案"
      open={open}
      onCancel={onClose}
      footer={null}
      width={900}
      destroyOnHidden
    >
      <div className="investment-compare-selectors">
        <Select
          allowClear
          placeholder="选择方案 A"
          value={firstId}
          options={options.filter((option) => option.value !== secondId)}
          onChange={setFirstId}
        />
        <Select
          allowClear
          placeholder="选择方案 B"
          value={secondId}
          options={options.filter((option) => option.value !== firstId)}
          onChange={setSecondId}
        />
      </div>
      {first && second ? (
        <>
          <Descriptions
            bordered
            column={2}
            items={[
              { key: 'first', label: '方案 A', children: first.name },
              { key: 'second', label: '方案 B', children: second.name },
            ]}
          />
          <Table
            rowKey="key"
            size="small"
            pagination={false}
            style={{ marginTop: 16 }}
            dataSource={metrics}
            columns={[
              { title: '指标', dataIndex: 'label', key: 'label' },
              { title: first.name, dataIndex: 'first', key: 'first' },
              { title: second.name, dataIndex: 'second', key: 'second' },
            ]}
          />
          <Collapse
            style={{ marginTop: 16 }}
            items={[
              {
                key: 'cashflow',
                label: '年度累计现金流对比',
                children: (
                  <Table
                    rowKey="year"
                    size="small"
                    pagination={false}
                    dataSource={cashflows}
                    columns={[
                      { title: '年度', dataIndex: 'year', key: 'year' },
                      {
                        title: first.name,
                        dataIndex: 'first',
                        key: 'first',
                        render: (value?: number) =>
                          value === undefined
                            ? '—'
                            : formatInvestmentMoney(value),
                      },
                      {
                        title: second.name,
                        dataIndex: 'second',
                        key: 'second',
                        render: (value?: number) =>
                          value === undefined
                            ? '—'
                            : formatInvestmentMoney(value),
                      },
                    ]}
                  />
                ),
              },
            ]}
          />
        </>
      ) : (
        <p className="empty-hint">选择两个方案进行对比。</p>
      )}
    </Modal>
  );
}
