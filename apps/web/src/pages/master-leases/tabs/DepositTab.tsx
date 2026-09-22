import { Alert, Descriptions, Empty, Space, Spin } from 'antd';
import {
  ApiError,
  useMasterLeasesControllerGetDeposit,
} from '@rental-hub/api-client';
import type {
  LandlordDepositDetailDto,
  LandlordDepositTransaction,
} from '@rental-hub/api-client';
import { EnumStatusTag, ResizableTable } from '../../../components';
import type { ResizableColumnType } from '../../../components';
import {
  enumLabel,
  DEPOSIT_STATUS,
  PAYMENT_METHOD,
} from '../../../constants/enums';
import { formatAmount, formatDate } from '../../../lib/format';
import { useStickyTable } from '../../../hooks/useStickyScroll';

/** 押金流水类型（房东押金只有 PAY/DEDUCT/RECOVER 三种） */
const DEPOSIT_TXN_TYPE: Record<string, string> = {
  PAY: '支付',
  DEDUCT: '扣减',
  RECOVER: '回收',
};

/** 押金 Tab：付房东押金详情 + 流水（付款走押金应付账单，台账自动同步） */
export function DepositTab({ masterLeaseId }: { masterLeaseId: string }) {
  const tableSticky = useStickyTable();
  const depositQuery = useMasterLeasesControllerGetDeposit(masterLeaseId);
  // 响应联合类型里 404 分支 data 为 void，运行态 200 时即 LandlordDepositDetailDto（无记录时后端可能直接给 null）
  const deposit = (depositQuery.data?.data ??
    null) as LandlordDepositDetailDto | null;
  const depositError = depositQuery.error as unknown;
  const notFound =
    !depositQuery.isLoading &&
    (deposit === null ||
      (depositError instanceof ApiError && depositError.status === 404));

  const txnColumns: ResizableColumnType<LandlordDepositTransaction>[] = [
    {
      title: '类型',
      dataIndex: 'type',
      key: 'type',
      width: 100,
      minWidth: 90,
      render: (v: string) => DEPOSIT_TXN_TYPE[v] ?? v,
    },
    {
      title: '金额',
      dataIndex: 'amount',
      key: 'amount',
      width: 110,
      minWidth: 100,
      align: 'right',
      render: (v: number) => formatAmount(v),
    },
    {
      title: '方式',
      dataIndex: 'method',
      key: 'method',
      width: 100,
      minWidth: 90,
      render: (v: string | null) => enumLabel(PAYMENT_METHOD, v),
    },
    {
      title: '时间',
      dataIndex: 'paidAt',
      key: 'paidAt',
      width: 115,
      minWidth: 100,
      render: (v: string) => formatDate(v),
    },
    {
      title: '备注',
      dataIndex: 'note',
      key: 'note',
      width: 200,
      minWidth: 120,
      ellipsis: true,
      render: (v: string | null) => v ?? '-',
    },
  ];

  if (depositQuery.isLoading) {
    return <Spin />;
  }

  if (notFound) {
    return <Empty description="暂无押金记录" />;
  }

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Alert
        type="info"
        showIcon
        message="押金付款在「应付记录」的押金应付账单中办理，付款后本台账自动同步。"
      />
      <Descriptions column={{ xs: 1, sm: 2, md: 5 }} size="small">
        <Descriptions.Item label="押金金额">
          {formatAmount(deposit?.amount)}
        </Descriptions.Item>
        <Descriptions.Item label="已付">
          {formatAmount(deposit?.paidAmount)}
        </Descriptions.Item>
        <Descriptions.Item label="被扣减">
          {formatAmount(deposit?.deductedAmount)}
        </Descriptions.Item>
        <Descriptions.Item label="已回收">
          {formatAmount(deposit?.refundedAmount)}
        </Descriptions.Item>
        <Descriptions.Item label="状态">
          <EnumStatusTag map={DEPOSIT_STATUS} value={deposit?.status} />
        </Descriptions.Item>
      </Descriptions>
      <ResizableTable
        rowKey="id"
        size="small"
        columns={txnColumns}
        dataSource={deposit?.transactions ?? []}
        sticky={tableSticky}
        scroll={{ x: 'max-content' }}
        pagination={{ pageSize: 20 }}
      />
    </Space>
  );
}
