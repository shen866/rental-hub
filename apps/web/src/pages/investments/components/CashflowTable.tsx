import { Table, Typography } from 'antd';
import type { CashflowRow } from '../../../lib/investment/calc';
import { cell } from '../../../lib/investment/metrics';

interface CashflowTableProps {
  cashflows: CashflowRow[];
}

function moneyCell(v: number) {
  return (
    <Typography.Text
      type={v < 0 ? 'danger' : undefined}
      style={{ fontVariantNumeric: 'tabular-nums' }}
    >
      {cell(v)}
    </Typography.Text>
  );
}

/** 年度现金流明细表：千分位两位小数，负数标红 */
export default function CashflowTable({ cashflows }: CashflowTableProps) {
  return (
    <Table<CashflowRow>
      size="small"
      rowKey="year"
      pagination={false}
      dataSource={cashflows}
      columns={[
        {
          title: '年份',
          dataIndex: 'year',
          width: 70,
          render: (y: number) => `第 ${y} 年`,
        },
        {
          title: '收入（元）',
          dataIndex: 'revenue',
          align: 'right',
          render: moneyCell,
        },
        {
          title: '承包租金（元）',
          dataIndex: 'landlordRent',
          align: 'right',
          render: moneyCell,
        },
        {
          title: '运营费（元）',
          dataIndex: 'opCost',
          align: 'right',
          render: moneyCell,
        },
        {
          title: 'NOI（元）',
          dataIndex: 'noi',
          align: 'right',
          render: moneyCell,
        },
        {
          title: '还本付息（元）',
          dataIndex: 'debtService',
          align: 'right',
          render: moneyCell,
        },
        {
          title: '净现金流（元）',
          dataIndex: 'netCF',
          align: 'right',
          render: moneyCell,
        },
        {
          title: '累计净现金流（元）',
          dataIndex: 'cumulative',
          align: 'right',
          render: moneyCell,
        },
      ]}
    />
  );
}
