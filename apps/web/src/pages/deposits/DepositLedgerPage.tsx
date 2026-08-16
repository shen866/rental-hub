import { useMemo, useState } from 'react';
import {
  Card,
  Col,
  Row,
  Select,
  Space,
  Statistic,
  Table,
  Tabs,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  useDepositsControllerList,
  useLandlordDepositsControllerList,
  type Deposit,
  type DepositTransaction,
  type DepositsControllerListStatus,
  type LandlordDeposit,
  type LandlordDepositTransaction,
  type LandlordDepositsControllerListStatus,
} from '@rental-hub/api-client';
import {
  DEPOSIT_STATUS,
  DEPOSIT_TRANSACTION_TYPE,
  DEPOSIT_TYPE,
  LANDLORD_DEPOSIT_TRANSACTION_TYPE,
  PAYMENT_METHOD,
  enumLabel,
  enumOptions,
  enumTag,
} from '../../constants/enums';
import { formatAmount, formatDateTime } from '../../lib/format';

/** 押金可用额 = 实收 − 已抵 − 已退（处置基准是实收，见领域设计 §4.3） */
function availableOf(
  deposit: Pick<Deposit, 'paidAmount' | 'deductedAmount' | 'refundedAmount'>,
): number {
  return deposit.paidAmount - deposit.deductedAmount - deposit.refundedAmount;
}

const tenantTransactionColumns: ColumnsType<DepositTransaction> = [
  {
    title: '时间',
    dataIndex: 'createdAt',
    render: (value: string) => formatDateTime(value),
  },
  {
    title: '类型',
    dataIndex: 'type',
    render: (value: string) => enumTag(DEPOSIT_TRANSACTION_TYPE, value),
  },
  {
    title: '金额',
    dataIndex: 'amount',
    align: 'right',
    render: (value: number) => formatAmount(value),
  },
  {
    title: '方式',
    dataIndex: 'method',
    render: (value: string | null) => enumLabel(PAYMENT_METHOD, value),
  },
  {
    title: '备注',
    dataIndex: 'note',
    render: (value: string | null) => value || '-',
  },
];

const landlordTransactionColumns: ColumnsType<LandlordDepositTransaction> = [
  {
    title: '时间',
    dataIndex: 'paidAt',
    render: (value: string) => formatDateTime(value),
  },
  {
    title: '类型',
    dataIndex: 'type',
    render: (value: string) =>
      enumTag(LANDLORD_DEPOSIT_TRANSACTION_TYPE, value),
  },
  {
    title: '金额',
    dataIndex: 'amount',
    align: 'right',
    render: (value: number) => formatAmount(value),
  },
  {
    title: '方式',
    dataIndex: 'method',
    render: (value: string | null) => enumLabel(PAYMENT_METHOD, value),
  },
  {
    title: '备注',
    dataIndex: 'note',
    render: (value: string | null) => value || '-',
  },
];

export default function DepositLedgerPage() {
  const [tenantStatus, setTenantStatus] =
    useState<DepositsControllerListStatus>();
  const [landlordStatus, setLandlordStatus] =
    useState<LandlordDepositsControllerListStatus>();

  const tenantQuery = useDepositsControllerList(
    tenantStatus ? { status: tenantStatus } : undefined,
  );
  const landlordQuery = useLandlordDepositsControllerList(
    landlordStatus ? { status: landlordStatus } : undefined,
  );
  const tenantDeposits = useMemo(
    () => tenantQuery.data?.data ?? [],
    [tenantQuery.data],
  );
  const landlordDeposits = useMemo(
    () => landlordQuery.data?.data ?? [],
    [landlordQuery.data],
  );

  // 押金净头寸 = 收租客押金负债（可用额合计）− 付房东押金资产（可用额合计）
  const tenantLiability = tenantDeposits.reduce(
    (sum, deposit) => sum + availableOf(deposit),
    0,
  );
  const landlordAsset = landlordDeposits.reduce(
    (sum, deposit) => sum + availableOf(deposit),
    0,
  );

  const tenantColumns: ColumnsType<Deposit> = [
    {
      title: '房间 / 租客',
      key: 'room',
      render: (_, record) => {
        const roomNo = record.lease?.room?.roomNo;
        const tenantName = record.lease?.tenant?.name;
        return roomNo
          ? `${roomNo}${tenantName ? ` - ${tenantName}` : ''}`
          : `租约 ${record.leaseId.slice(0, 8)}`;
      },
    },
    {
      title: '类型',
      dataIndex: 'type',
      render: (value: string) => enumLabel(DEPOSIT_TYPE, value),
    },
    {
      title: '应收',
      dataIndex: 'amount',
      align: 'right',
      render: (value: number) => formatAmount(value),
    },
    {
      title: '已收',
      dataIndex: 'paidAmount',
      align: 'right',
      render: (value: number) => formatAmount(value),
    },
    {
      title: '已抵',
      dataIndex: 'deductedAmount',
      align: 'right',
      render: (value: number) => (value > 0 ? formatAmount(value) : '-'),
    },
    {
      title: '已退',
      dataIndex: 'refundedAmount',
      align: 'right',
      render: (value: number) => (value > 0 ? formatAmount(value) : '-'),
    },
    {
      title: '可用额',
      key: 'available',
      align: 'right',
      render: (_, record) => formatAmount(availableOf(record)),
    },
    {
      title: '状态',
      dataIndex: 'status',
      render: (value: string) => enumTag(DEPOSIT_STATUS, value),
    },
  ];

  const landlordColumns: ColumnsType<LandlordDeposit> = [
    {
      title: '公寓 / 房东',
      key: 'apartment',
      render: (_, record) => {
        const apartmentName = record.masterLease?.apartment?.name;
        const landlordName = record.masterLease?.landlord?.name;
        return apartmentName
          ? `${apartmentName}${landlordName ? ` - ${landlordName}` : ''}`
          : `合同 ${record.masterLeaseId.slice(0, 8)}`;
      },
    },
    {
      title: '应付',
      dataIndex: 'amount',
      align: 'right',
      render: (value: number) => formatAmount(value),
    },
    {
      title: '已付',
      dataIndex: 'paidAmount',
      align: 'right',
      render: (value: number) => formatAmount(value),
    },
    {
      title: '被扣',
      dataIndex: 'deductedAmount',
      align: 'right',
      render: (value: number) => (value > 0 ? formatAmount(value) : '-'),
    },
    {
      title: '已回收',
      dataIndex: 'refundedAmount',
      align: 'right',
      render: (value: number) => (value > 0 ? formatAmount(value) : '-'),
    },
    {
      title: '可用额',
      key: 'available',
      align: 'right',
      render: (_, record) => formatAmount(availableOf(record)),
    },
    {
      title: '状态',
      dataIndex: 'status',
      render: (value: string) => enumTag(DEPOSIT_STATUS, value),
    },
  ];

  return (
    <Card title="押金台账">
      <Row gutter={16} style={{ marginBottom: 16 }}>
        <Col span={8}>
          <Card size="small">
            <Statistic
              title="收租客押金负债（可用额合计）"
              value={tenantLiability}
              precision={2}
              prefix="¥"
            />
          </Card>
        </Col>
        <Col span={8}>
          <Card size="small">
            <Statistic
              title="付房东押金资产（可用额合计）"
              value={landlordAsset}
              precision={2}
              prefix="¥"
            />
          </Card>
        </Col>
        <Col span={8}>
          <Card size="small">
            <Statistic
              title="押金净头寸（负债 − 资产）"
              value={tenantLiability - landlordAsset}
              precision={2}
              prefix="¥"
            />
          </Card>
        </Col>
      </Row>

      <Tabs
        items={[
          {
            key: 'tenant',
            label: '收租客押金',
            children: (
              <>
                <Space style={{ marginBottom: 16 }}>
                  <Select
                    allowClear
                    placeholder="按状态筛选"
                    style={{ width: 160 }}
                    options={enumOptions(DEPOSIT_STATUS)}
                    value={tenantStatus}
                    onChange={(value) => setTenantStatus(value)}
                  />
                  <Typography.Text type="secondary">
                    展开行可查看押金流水
                  </Typography.Text>
                </Space>
                <Table<Deposit>
                  rowKey="id"
                  loading={tenantQuery.isLoading}
                  columns={tenantColumns}
                  dataSource={tenantDeposits}
                  pagination={{ pageSize: 20 }}
                  expandable={{
                    expandedRowRender: (record) => (
                      <Table<DepositTransaction>
                        rowKey="id"
                        size="small"
                        columns={tenantTransactionColumns}
                        dataSource={record.transactions ?? []}
                        pagination={false}
                      />
                    ),
                  }}
                />
              </>
            ),
          },
          {
            key: 'landlord',
            label: '付房东押金',
            children: (
              <>
                <Space style={{ marginBottom: 16 }}>
                  <Select
                    allowClear
                    placeholder="按状态筛选"
                    style={{ width: 160 }}
                    options={enumOptions(DEPOSIT_STATUS)}
                    value={landlordStatus}
                    onChange={(value) => setLandlordStatus(value)}
                  />
                  <Typography.Text type="secondary">
                    展开行可查看押金流水
                  </Typography.Text>
                </Space>
                <Table<LandlordDeposit>
                  rowKey="id"
                  loading={landlordQuery.isLoading}
                  columns={landlordColumns}
                  dataSource={landlordDeposits}
                  pagination={{ pageSize: 20 }}
                  expandable={{
                    expandedRowRender: (record) => (
                      <Table<LandlordDepositTransaction>
                        rowKey="id"
                        size="small"
                        columns={landlordTransactionColumns}
                        dataSource={record.transactions ?? []}
                        pagination={false}
                      />
                    ),
                  }}
                />
              </>
            ),
          },
        ]}
      />
    </Card>
  );
}
