import { Button } from 'antd';
import type { ApartmentPeriodResultDto } from '@rental-hub/api-client';
import {
  MoneyText,
  PageCard,
  ResizableTable,
  type ResizableColumnType,
} from '../../../components';
import { formatAmount, formatPercent } from '../../../lib/format';
import type { useStickyTable } from '../../../hooks/useStickyScroll';

type Sticky = ReturnType<typeof useStickyTable>;

interface ApartmentTableProps {
  rows: ApartmentPeriodResultDto[];
  apartmentNames: Map<string, string>;
  loading: boolean;
  sticky: Sticky;
  period: string;
  onReconcile: (row: ApartmentPeriodResultDto) => void;
}

/** 毛利为负时红色 */
function profitTone(value: number | undefined) {
  return value !== undefined && value < 0
    ? ('red' as const)
    : ('green' as const);
}

/** 各公寓本月经营明细：应收 / 应付 / 已收 / 待收 / 毛利 / 出租率 / 空置成本 */
export default function ApartmentTable({
  rows,
  apartmentNames,
  loading,
  sticky,
  period,
  onReconcile,
}: ApartmentTableProps) {
  const columns: ResizableColumnType<ApartmentPeriodResultDto>[] = [
    {
      title: '公寓',
      dataIndex: 'apartmentId',
      width: 200,
      minWidth: 140,
      render: (_: unknown, row: ApartmentPeriodResultDto) => {
        const name = apartmentNames.get(row.apartmentId) ?? row.apartmentId;
        return (
          <div>
            <b style={{ color: 'var(--text-1)' }}>{name}</b>
            <div className="ux-note">
              {row.effectiveLeaseCount ?? 0} 间 · 已租{' '}
              {row.occupiedRoomCount ?? 0}
            </div>
          </div>
        );
      },
    },
    {
      title: '应收',
      dataIndex: 'receivable',
      align: 'right',
      width: 120,
      minWidth: 100,
      render: (value: number) => (
        <span className="amount">{formatAmount(value)}</span>
      ),
    },
    {
      title: '应付',
      dataIndex: 'payable',
      align: 'right',
      width: 120,
      minWidth: 100,
      render: (value: number) => (
        <span className="num">{formatAmount(value)}</span>
      ),
    },
    {
      title: '已收',
      align: 'right',
      width: 120,
      minWidth: 100,
      render: (_: unknown, row: ApartmentPeriodResultDto) => {
        // tenantReceivableRemaining 由服务端在行内返回，生成模型尚未包含该字段
        const remaining = (row as unknown as Record<string, number | undefined>)
          .tenantReceivableRemaining;
        return (
          <span className="num">
            {formatAmount((row.receivable ?? 0) - (remaining ?? 0))}
          </span>
        );
      },
    },
    {
      title: '待收',
      dataIndex: 'tenantReceivableRemaining',
      align: 'right',
      width: 120,
      minWidth: 100,
      render: (value: number) => (
        <span className={`amount${value > 0 ? ' red' : ''}`}>
          {formatAmount(value)}
        </span>
      ),
    },
    {
      title: '毛利',
      dataIndex: 'grossProfit',
      align: 'right',
      width: 120,
      minWidth: 100,
      render: (value: number) => (
        <MoneyText value={value} tone={profitTone(value)} plusSign />
      ),
    },
    {
      title: '出租率',
      dataIndex: 'occupancy',
      align: 'right',
      width: 100,
      minWidth: 90,
      render: (value: number) => (
        <span className="num">{formatPercent(value)}</span>
      ),
    },
    {
      title: '空置成本',
      dataIndex: 'vacancyCost',
      align: 'right',
      width: 120,
      minWidth: 100,
      render: (value: number) => (
        <span className="num">{formatAmount(value)}</span>
      ),
    },
    {
      title: '操作',
      key: 'actions',
      align: 'right',
      width: 90,
      minWidth: 90,
      render: (_: unknown, record: ApartmentPeriodResultDto) => (
        <Button size="small" onClick={() => onReconcile(record)}>
          对账
        </Button>
      ),
    },
  ];

  return (
    <PageCard title="各公寓本月经营明细" extra={<>{period} 经营月份</>}>
      <ResizableTable<ApartmentPeriodResultDto>
        rowKey="apartmentId"
        columns={columns}
        sticky={sticky}
        dataSource={rows}
        loading={loading}
        pagination={false}
        scroll={{ x: 'max-content' }}
      />
    </PageCard>
  );
}
