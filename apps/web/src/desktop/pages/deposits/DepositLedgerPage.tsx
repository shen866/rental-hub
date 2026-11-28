import { useMemo, useState } from 'react';
import { Select, Space, Tabs, Typography } from 'antd';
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
} from '../../constants/enums';
import { DICTIONARY_PAGE_SIZE } from '../../constants/pagination';
import { usePagination } from '../../hooks/usePagination';
import { useStickyTable } from '../../hooks/useStickyScroll';
import { formatDateTime } from '../../lib/format';
import {
  EmptyState,
  EnumStatusTag,
  MoneyText,
  PageCard,
  PageHeader,
  ResizableTable,
  StatCard,
  type ResizableColumnType,
} from '../../components';

/** 押金可用额 = 实收 − 已抵 − 已退（处置基准是实收，见领域设计 §4.3） */
function availableOf(
  deposit: Pick<Deposit, 'paidAmount' | 'deductedAmount' | 'refundedAmount'>,
): number {
  return deposit.paidAmount - deposit.deductedAmount - deposit.refundedAmount;
}

const tenantTransactionColumns: ResizableColumnType<DepositTransaction>[] = [
  {
    title: '时间',
    dataIndex: 'createdAt',
    width: 160,
    minWidth: 130,
    render: (value: string) => formatDateTime(value),
  },
  {
    title: '类型',
    dataIndex: 'type',
    width: 100,
    minWidth: 90,
    render: (value: string) => (
      <EnumStatusTag map={DEPOSIT_TRANSACTION_TYPE} value={value} />
    ),
  },
  {
    title: '金额',
    dataIndex: 'amount',
    width: 110,
    minWidth: 100,
    align: 'right',
    render: (value: number) => <MoneyText value={value} />,
  },
  {
    title: '方式',
    dataIndex: 'method',
    width: 100,
    minWidth: 90,
    render: (value: string | null) => enumLabel(PAYMENT_METHOD, value),
  },
  {
    title: '备注',
    dataIndex: 'note',
    width: 180,
    minWidth: 120,
    ellipsis: true,
    render: (value: string | null) => value || '-',
  },
];

const landlordTransactionColumns: ResizableColumnType<LandlordDepositTransaction>[] =
  [
    {
      title: '时间',
      dataIndex: 'paidAt',
      width: 160,
      minWidth: 130,
      render: (value: string) => formatDateTime(value),
    },
    {
      title: '类型',
      dataIndex: 'type',
      width: 100,
      minWidth: 90,
      render: (value: string) => (
        <EnumStatusTag map={LANDLORD_DEPOSIT_TRANSACTION_TYPE} value={value} />
      ),
    },
    {
      title: '金额',
      dataIndex: 'amount',
      width: 110,
      minWidth: 100,
      align: 'right',
      render: (value: number) => <MoneyText value={value} />,
    },
    {
      title: '方式',
      dataIndex: 'method',
      width: 100,
      minWidth: 90,
      render: (value: string | null) => enumLabel(PAYMENT_METHOD, value),
    },
    {
      title: '备注',
      dataIndex: 'note',
      width: 180,
      minWidth: 120,
      ellipsis: true,
      render: (value: string | null) => value || '-',
    },
  ];

/** 分别展示租客押金与房东押金，两个视图独立分页。 */
export default function DepositLedgerPage() {
  const [tenantStatus, setTenantStatus] =
    useState<DepositsControllerListStatus>();
  const [landlordStatus, setLandlordStatus] =
    useState<LandlordDepositsControllerListStatus>();

  const tableSticky = useStickyTable();
  const tenantPagination = usePagination();
  const landlordPagination = usePagination();

  // 净头寸需要全量押金才能算准，因此一次取满（后端 pageSize 上限 1000），表格再前端分页展示
  const tenantQuery = useDepositsControllerList({
    ...(tenantStatus ? { status: tenantStatus } : {}),
    pageSize: DICTIONARY_PAGE_SIZE,
  });
  const landlordQuery = useLandlordDepositsControllerList({
    ...(landlordStatus ? { status: landlordStatus } : {}),
    pageSize: DICTIONARY_PAGE_SIZE,
  });

  const tenantDeposits = useMemo(
    () => tenantQuery.data?.data?.items ?? [],
    [tenantQuery.data],
  );
  const landlordDeposits = useMemo(
    () => landlordQuery.data?.data?.items ?? [],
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
  const tenantColumns: ResizableColumnType<Deposit>[] = [
    {
      title: '房间 / 租客',
      key: 'room',
      width: 160,
      minWidth: 120,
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
      width: 100,
      minWidth: 90,
      render: (value: string) => enumLabel(DEPOSIT_TYPE, value),
    },
    {
      title: '应收',
      dataIndex: 'amount',
      width: 110,
      minWidth: 100,
      align: 'right',
      render: (value: number) => <MoneyText value={value} />,
    },
    {
      title: '已收',
      dataIndex: 'paidAmount',
      width: 110,
      minWidth: 100,
      align: 'right',
      render: (value: number) => <MoneyText value={value} tone="green" />,
    },
    {
      title: '已抵',
      dataIndex: 'deductedAmount',
      width: 110,
      minWidth: 100,
      align: 'right',
      render: (value: number) =>
        value > 0 ? <MoneyText value={value} /> : '-',
    },
    {
      title: '已退',
      dataIndex: 'refundedAmount',
      width: 110,
      minWidth: 100,
      align: 'right',
      render: (value: number) =>
        value > 0 ? <MoneyText value={value} /> : '-',
    },
    {
      title: '可用额',
      key: 'available',
      width: 110,
      minWidth: 100,
      align: 'right',
      render: (_, record) => <MoneyText value={availableOf(record)} strong />,
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      minWidth: 80,
      render: (value: string) => (
        <EnumStatusTag map={DEPOSIT_STATUS} value={value} />
      ),
    },
  ];
  const landlordColumns: ResizableColumnType<LandlordDeposit>[] = [
    {
      title: '公寓 / 房东',
      key: 'apartment',
      width: 180,
      minWidth: 140,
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
      width: 110,
      minWidth: 100,
      align: 'right',
      render: (value: number) => <MoneyText value={value} />,
    },
    {
      title: '已付',
      dataIndex: 'paidAmount',
      width: 110,
      minWidth: 100,
      align: 'right',
      render: (value: number) => <MoneyText value={value} tone="red" />,
    },
    {
      title: '被扣',
      dataIndex: 'deductedAmount',
      width: 110,
      minWidth: 100,
      align: 'right',
      render: (value: number) =>
        value > 0 ? <MoneyText value={value} /> : '-',
    },
    {
      title: '已回收',
      dataIndex: 'refundedAmount',
      width: 110,
      minWidth: 100,
      align: 'right',
      render: (value: number) =>
        value > 0 ? <MoneyText value={value} /> : '-',
    },
    {
      title: '可用额',
      key: 'available',
      width: 110,
      minWidth: 100,
      align: 'right',
      render: (_, record) => <MoneyText value={availableOf(record)} strong />,
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      minWidth: 80,
      render: (value: string) => (
        <EnumStatusTag map={DEPOSIT_STATUS} value={value} />
      ),
    },
  ];

  const handleTenantStatusChange = (value: DepositsControllerListStatus) => {
    setTenantStatus(value);
    tenantPagination.setPage(1);
  };

  const handleLandlordStatusChange = (
    value: LandlordDepositsControllerListStatus,
  ) => {
    setLandlordStatus(value);
    landlordPagination.setPage(1);
  };

  return (
    <>
      <PageHeader
        title="押金台账"
        sub="收租客押金与付房东押金双向台账，押金净头寸 = 收租客可用额 − 付房东可用额。"
      />
      <PageCard>
        <div className="ux-kpi-grid" style={{ marginBottom: 20 }}>
          <StatCard
            title="收租客押金负债（可用额合计）"
            value={tenantQuery.isLoading ? null : tenantLiability}
            amount
            tone="red"
            sub="应向租客退还的押金总额"
          />
          <StatCard
            title="付房东押金资产（可用额合计）"
            value={landlordQuery.isLoading ? null : landlordAsset}
            amount
            tone="green"
            sub="垫付给房东、可回收的押金总额"
          />
          <StatCard
            title="押金净头寸（负债 − 资产）"
            value={
              tenantQuery.isLoading || landlordQuery.isLoading
                ? null
                : tenantLiability - landlordAsset
            }
            amount
            sub="正数代表资金被占用，负数代表持有租客资金"
          />
        </div>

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
                      placeholder="请选择状态"
                      style={{ width: 160 }}
                      options={enumOptions(DEPOSIT_STATUS)}
                      value={tenantStatus}
                      onChange={handleTenantStatusChange}
                    />
                    <Typography.Text type="secondary">
                      展开行可查看押金流水
                    </Typography.Text>
                  </Space>
                  <ResizableTable<Deposit>
                    rowKey="id"
                    sticky={tableSticky}
                    loading={tenantQuery.isLoading}
                    columns={tenantColumns}
                    dataSource={tenantDeposits}
                    scroll={{ x: 'max-content' }}
                    locale={{
                      emptyText: <EmptyState icon="🔒" text="暂无押金记录" />,
                    }}
                    pagination={{
                      ...tenantPagination.pagination,
                      total: tenantDeposits.length,
                    }}
                    expandable={{
                      expandedRowRender: (record) => (
                        <ResizableTable<DepositTransaction>
                          rowKey="id"
                          size="small"
                          columns={tenantTransactionColumns}
                          dataSource={record.transactions ?? []}
                          scroll={{ x: 'max-content' }}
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
                      placeholder="请选择状态"
                      style={{ width: 160 }}
                      options={enumOptions(DEPOSIT_STATUS)}
                      value={landlordStatus}
                      onChange={handleLandlordStatusChange}
                    />
                    <Typography.Text type="secondary">
                      展开行可查看押金流水
                    </Typography.Text>
                  </Space>
                  <ResizableTable<LandlordDeposit>
                    rowKey="id"
                    sticky={tableSticky}
                    loading={landlordQuery.isLoading}
                    columns={landlordColumns}
                    dataSource={landlordDeposits}
                    scroll={{ x: 'max-content' }}
                    locale={{
                      emptyText: <EmptyState icon="🔒" text="暂无押金记录" />,
                    }}
                    pagination={{
                      ...landlordPagination.pagination,
                      total: landlordDeposits.length,
                    }}
                    expandable={{
                      expandedRowRender: (record) => (
                        <ResizableTable<LandlordDepositTransaction>
                          rowKey="id"
                          size="small"
                          columns={landlordTransactionColumns}
                          dataSource={record.transactions ?? []}
                          scroll={{ x: 'max-content' }}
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
      </PageCard>
    </>
  );
}
