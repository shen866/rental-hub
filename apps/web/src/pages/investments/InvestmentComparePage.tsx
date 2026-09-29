import { PageCard, PageHeader } from '../../components';
import { Select, Space, Table, Typography } from 'antd';
import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  useInvestmentsControllerGetById,
  useInvestmentsControllerList,
} from '@rental-hub/api-client';
import { buildModel } from '../../lib/investment/calc';
import { scenarioToInputs } from '../../lib/investment/defaults';
import { buildCompareRows } from './compare-rows';
import type { CompareRowView } from './compare-rows';
import CompareChart from './components/CompareChart';

function HighlightedValue({ text, active }: { text: string; active: boolean }) {
  return (
    <span
      style={
        active
          ? {
              background: '#f6ffed',
              borderRadius: 4,
              padding: '2px 6px',
              fontWeight: 600,
            }
          : undefined
      }
    >
      {text}
    </span>
  );
}

/** 投资测算方案对比：两方案的指标并排比较 + 累计现金流走势 */
export default function InvestmentComparePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const aId = searchParams.get('a') ?? undefined;
  const bId = searchParams.get('b') ?? undefined;

  const listQuery = useInvestmentsControllerList({ page: 1, pageSize: 100 });
  const options = (listQuery.data?.data?.items ?? []).map((item) => ({
    value: item.id,
    label: item.name,
  }));

  const respA = useInvestmentsControllerGetById(aId, {
    query: { enabled: !!aId },
  }).data;
  const respB = useInvestmentsControllerGetById(bId, {
    query: { enabled: !!bId },
  }).data;
  const scenarioA = respA?.status === 200 ? respA.data : undefined;
  const scenarioB = respB?.status === 200 ? respB.data : undefined;

  const modelA = useMemo(
    () => (scenarioA ? buildModel(scenarioToInputs(scenarioA)) : null),
    [scenarioA],
  );
  const modelB = useMemo(
    () => (scenarioB ? buildModel(scenarioToInputs(scenarioB)) : null),
    [scenarioB],
  );
  const rows = useMemo(
    () => (modelA && modelB ? buildCompareRows(modelA, modelB) : []),
    [modelA, modelB],
  );

  const selectFor = (key: 'a' | 'b', value?: string) => (
    <Select
      style={{ width: 240 }}
      placeholder="选择测算方案"
      options={options}
      value={value}
      showSearch
      optionFilterProp="label"
      onChange={(next) => {
        setSearchParams((params) => {
          if (next) params.set(key, next);
          else params.delete(key);
          return params;
        });
      }}
      allowClear
    />
  );

  return (
    <>
      <PageHeader
        title="方案对比"
        actions={
          <Space>
            {selectFor('a', aId)}
            <Typography.Text type="secondary">对比</Typography.Text>
            {selectFor('b', bId)}
          </Space>
        }
      />
      <PageCard title="指标对比">
        <Table<CompareRowView>
          rowKey="key"
          size="middle"
          pagination={false}
          loading={!modelA || !modelB}
          dataSource={rows}
          columns={[
            {
              title: '指标',
              dataIndex: 'label',
              key: 'label',
              width: 180,
            },
            {
              title: scenarioA?.name ?? '方案 A',
              dataIndex: 'a',
              key: 'a',
              align: 'right',
              render: (text: string, record) => (
                <HighlightedValue text={text} active={record.better === 'a'} />
              ),
            },
            {
              title: scenarioB?.name ?? '方案 B',
              dataIndex: 'b',
              key: 'b',
              align: 'right',
              render: (text: string, record) => (
                <HighlightedValue text={text} active={record.better === 'b'} />
              ),
            },
            {
              title: '差值（B−A）',
              dataIndex: 'diff',
              key: 'diff',
              align: 'right',
              render: (text: string) => (
                <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                  {text}
                </span>
              ),
            },
          ]}
        />
      </PageCard>
      {modelA && modelB && (
        <PageCard title="累计现金流走势（万元）">
          <CompareChart
            seriesA={{
              name: scenarioA?.name ?? '方案 A',
              cashflows: modelA.cashflows,
            }}
            seriesB={{
              name: scenarioB?.name ?? '方案 B',
              cashflows: modelB.cashflows,
            }}
          />
        </PageCard>
      )}
    </>
  );
}
