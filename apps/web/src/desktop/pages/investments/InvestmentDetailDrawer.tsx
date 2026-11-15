import { Descriptions, Drawer, Table, Typography } from 'antd';
import type { InvestmentScenarioDto } from '@rental-hub/api-client';
import {
  buildModel,
  formatInvestmentMoney,
  investmentDetailedMetrics,
  scenarioToInputs,
} from '@rental-hub/investment-model';

/** Show summary metrics and year-by-year cash flow for one scenario. */
export default function InvestmentDetailDrawer({
  scenario,
  onClose,
}: {
  scenario: InvestmentScenarioDto | null;
  onClose: () => void;
}) {
  const model = scenario ? buildModel(scenarioToInputs(scenario)) : null;
  const metrics = model ? investmentDetailedMetrics(model) : [];

  return (
    <Drawer
      title={scenario ? `${scenario.name} · 测算结果` : '测算结果'}
      open={Boolean(scenario)}
      onClose={onClose}
      width={760}
      destroyOnHidden
    >
      {scenario && model && (
        <>
          <Typography.Title level={5}>投资概览</Typography.Title>
          <Descriptions
            bordered
            column={2}
            items={[
              {
                key: 'totalInvest',
                label: '总投入',
                children: formatInvestmentMoney(model.totalInvest),
              },
              {
                key: 'equity',
                label: '自有资金',
                children: formatInvestmentMoney(model.equity),
              },
              {
                key: 'balance',
                label: '退出剩余本金',
                children: formatInvestmentMoney(model.balanceRemaining),
              },
              {
                key: 'revenue',
                label: '首年收入',
                children: formatInvestmentMoney(model.year1.revenue),
              },
              {
                key: 'noi',
                label: '首年 NOI',
                children: formatInvestmentMoney(model.year1.noi),
              },
            ]}
          />
          <Typography.Title level={5} style={{ marginTop: 24 }}>
            收益指标
          </Typography.Title>
          <Descriptions
            bordered
            column={2}
            items={metrics.map((item) => ({
              key: item.label,
              label: item.label,
              children: item.value,
            }))}
          />
          <Typography.Title level={5} style={{ marginTop: 24 }}>
            年度现金流明细
          </Typography.Title>
          <Table
            rowKey="year"
            size="small"
            pagination={false}
            scroll={{ x: 'max-content' }}
            dataSource={model.cashflows}
            columns={[
              { title: '年度', dataIndex: 'year', key: 'year' },
              {
                title: '收入',
                dataIndex: 'revenue',
                key: 'revenue',
                render: formatInvestmentMoney,
              },
              {
                title: '承包租金',
                dataIndex: 'landlordRent',
                key: 'landlordRent',
                render: formatInvestmentMoney,
              },
              {
                title: '运营成本',
                dataIndex: 'opCost',
                key: 'opCost',
                render: formatInvestmentMoney,
              },
              {
                title: 'NOI',
                dataIndex: 'noi',
                key: 'noi',
                render: formatInvestmentMoney,
              },
              {
                title: '还本付息',
                dataIndex: 'debtService',
                key: 'debtService',
                render: formatInvestmentMoney,
              },
              {
                title: '净现金流',
                dataIndex: 'netCF',
                key: 'netCF',
                render: formatInvestmentMoney,
              },
              {
                title: '累计现金流',
                dataIndex: 'cumulative',
                key: 'cumulative',
                render: formatInvestmentMoney,
              },
            ]}
          />
        </>
      )}
    </Drawer>
  );
}
