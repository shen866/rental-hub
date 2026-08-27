import { ReloadOutlined } from '@ant-design/icons';
import {
  Button,
  Card,
  Col,
  DatePicker,
  Descriptions,
  Drawer,
  Row,
  Space,
  Spin,
  Statistic,
  Table,
} from 'antd';
import type { TableProps } from 'antd';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import { useMemo, useState } from 'react';
import {
  useApartmentsControllerList,
  useBillsControllerOverdueSummary,
  useLedgerControllerApartmentPeriod,
  useLedgerControllerOverview,
} from '@rental-hub/api-client';
import type {
  ApartmentPeriodResultDto,
  LedgerOverviewResponseDto,
} from '@rental-hub/api-client';
import { formatAmount, formatPercent } from '../lib/format';

/** 毛利为负时红色 */
function profitStyle(
  value: number | undefined,
): React.CSSProperties | undefined {
  return value !== undefined && value < 0 ? { color: '#cf1322' } : undefined;
}

/** 工作台：组织级经营概览 + 公寓账期明细 + 单公寓对账 */
export default function DashboardPage() {
  const [month, setMonth] = useState<Dayjs>(() => dayjs());
  const period = month.format('YYYY-MM');
  const [selected, setSelected] = useState<ApartmentPeriodResultDto | null>(
    null,
  );

  const overviewQuery = useLedgerControllerOverview({ period });
  const overview: LedgerOverviewResponseDto | null =
    overviewQuery.data?.data ?? null;
  const rows = overview?.rows ?? [];

  const apartmentsQuery = useApartmentsControllerList();
  const apartmentNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const apartment of apartmentsQuery.data?.data ?? []) {
      map.set(apartment.id, apartment.name);
    }
    return map;
  }, [apartmentsQuery.data]);

  const detailQuery = useLedgerControllerApartmentPeriod(
    selected?.apartmentId ?? '',
    { period },
    { query: { enabled: selected !== null } },
  );
  const detail: ApartmentPeriodResultDto | null =
    detailQuery.data?.data ?? null;

  const stats = [
    { title: '公寓数', value: overview?.apartmentCount },
    { title: '应收', value: overview?.receivable, amount: true },
    { title: '应付', value: overview?.payable, amount: true },
    { title: '毛利', value: overview?.grossProfit, amount: true, profit: true },
    { title: '水电差价', value: overview?.utilityDiff, amount: true },
    { title: '空置成本', value: overview?.vacancyCost, amount: true },
    { title: '押金净头寸', value: overview?.depositNetPosition, amount: true },
  ];

  // 逾期汇总（B-4 / F-13）：逾期单数 + 逾期金额合计
  const overdueQuery = useBillsControllerOverdueSummary();
  const overdueSummary = overdueQuery.data?.data ?? null;

  const columns: TableProps<ApartmentPeriodResultDto>['columns'] = [
    {
      title: '公寓',
      dataIndex: 'apartmentId',
      render: (id: string) => apartmentNames.get(id) ?? id,
    },
    {
      title: '应收',
      dataIndex: 'receivable',
      align: 'right',
      render: (value: number) => formatAmount(value),
    },
    {
      title: '应付',
      dataIndex: 'payable',
      align: 'right',
      render: (value: number) => formatAmount(value),
    },
    {
      title: '毛利',
      dataIndex: 'grossProfit',
      align: 'right',
      render: (value: number) => (
        <span style={profitStyle(value)}>{formatAmount(value)}</span>
      ),
    },
    {
      title: '水电差价',
      dataIndex: 'utilityDiff',
      align: 'right',
      render: (value: number) => formatAmount(value),
    },
    {
      title: '空置成本',
      dataIndex: 'vacancyCost',
      align: 'right',
      render: (value: number) => formatAmount(value),
    },
    {
      title: '出租率',
      dataIndex: 'occupancy',
      align: 'right',
      render: (value: number) => formatPercent(value),
    },
    {
      title: '租金覆盖度',
      dataIndex: 'rentCoverage',
      align: 'right',
      render: (value: number | null) => formatPercent(value),
    },
    {
      title: '押金净头寸',
      dataIndex: 'depositNetPosition',
      align: 'right',
      render: (value: number) => formatAmount(value),
    },
    {
      title: '操作',
      key: 'actions',
      render: (_, record) => (
        <Button type="link" size="small" onClick={() => setSelected(record)}>
          对账
        </Button>
      ),
    },
  ];

  const selectedName = selected
    ? (apartmentNames.get(selected.apartmentId) ?? selected.apartmentId)
    : '';

  return (
    <Card
      title="工作台"
      extra={
        <Space>
          <DatePicker
            picker="month"
            value={month}
            allowClear={false}
            onChange={(value) => {
              if (value) {
                setMonth(value);
              }
            }}
          />
          <Button
            icon={<ReloadOutlined />}
            onClick={() => void overviewQuery.refetch()}
          >
            刷新
          </Button>
        </Space>
      }
    >
      <Spin spinning={overviewQuery.isLoading}>
        <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
          {stats.map((stat) => (
            <Col key={stat.title} xs={12} sm={12} md={8} lg={6} xl={6}>
              <Card size="small">
                <Statistic
                  title={stat.title}
                  value={
                    stat.value === undefined
                      ? '-'
                      : stat.amount
                        ? formatAmount(stat.value)
                        : stat.value
                  }
                  valueStyle={stat.profit ? profitStyle(stat.value) : undefined}
                />
              </Card>
            </Col>
          ))}
        </Row>
      </Spin>

      {overdueSummary && overdueSummary.totalCount > 0 && (
        <Card
          size="small"
          style={{ marginBottom: 24, borderColor: '#ffccc7' }}
          title={
            <span style={{ color: '#cf1322' }}>
              逾期汇总（截止日期已过且未结清）
            </span>
          }
        >
          <Space size={32} wrap>
            <Statistic
              title="逾期单数"
              value={overdueSummary.totalCount}
              valueStyle={{ color: '#cf1322' }}
            />
            <Statistic
              title="逾期金额合计"
              value={formatAmount(overdueSummary.totalAmount)}
              valueStyle={{ color: '#cf1322' }}
            />
            {overdueSummary.byApartment.map((item) => (
              <Statistic
                key={item.apartmentId}
                title={`${item.apartmentName ?? item.apartmentId} 逾期`}
                value={formatAmount(item.amount)}
                suffix={`（${item.count} 单）`}
                valueStyle={{ color: '#cf1322' }}
              />
            ))}
          </Space>
        </Card>
      )}

      <Table<ApartmentPeriodResultDto>
        rowKey="apartmentId"
        columns={columns}
        dataSource={rows}
        loading={overviewQuery.isLoading}
        pagination={{ pageSize: 20 }}
      />

      <Drawer
        title={`对账：${selectedName}（${period}）`}
        open={selected !== null}
        onClose={() => setSelected(null)}
        width={480}
      >
        <Spin spinning={detailQuery.isLoading}>
          <Descriptions
            column={1}
            bordered
            size="small"
            items={[
              { key: 'period', label: '账期', children: detail?.period ?? '-' },
              {
                key: 'receivable',
                label: '应收',
                children: formatAmount(detail?.receivable),
              },
              {
                key: 'payable',
                label: '应付',
                children: formatAmount(detail?.payable),
              },
              {
                key: 'grossProfit',
                label: '毛利',
                children: (
                  <span style={profitStyle(detail?.grossProfit)}>
                    {formatAmount(detail?.grossProfit)}
                  </span>
                ),
              },
              {
                key: 'utilityDiff',
                label: '水电差价',
                children: formatAmount(detail?.utilityDiff),
              },
              {
                key: 'vacancyCost',
                label: '空置成本',
                children: formatAmount(detail?.vacancyCost),
              },
              {
                key: 'occupancy',
                label: '出租率',
                children: formatPercent(detail?.occupancy),
              },
              {
                key: 'rentCoverage',
                label: '租金覆盖度',
                children: formatPercent(detail?.rentCoverage),
              },
              {
                key: 'tenantDepositNet',
                label: '租客押金净额',
                children: formatAmount(detail?.tenantDepositNet),
              },
              {
                key: 'landlordDepositNet',
                label: '房东押金净额',
                children: formatAmount(detail?.landlordDepositNet),
              },
              {
                key: 'depositNetPosition',
                label: '押金净头寸',
                children: formatAmount(detail?.depositNetPosition),
              },
              {
                key: 'effectiveLeaseCount',
                label: '生效租约数',
                children: detail?.effectiveLeaseCount ?? '-',
              },
            ]}
          />
        </Spin>
      </Drawer>
    </Card>
  );
}
