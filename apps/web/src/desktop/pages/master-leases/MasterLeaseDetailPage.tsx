import { useState } from 'react';
import {
  Button,
  Card,
  Descriptions,
  Empty,
  Popconfirm,
  Space,
  Spin,
  Tabs,
  Tooltip,
} from 'antd';
import { useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  getExpensesControllerListQueryKey,
  useExpensesControllerList,
  useMasterLeasesControllerGetById,
  useMasterLeasesControllerGetDeposit,
} from '@rental-hub/api-client';
import type {
  LandlordDepositDetailDto,
  MasterLeaseEscalation,
} from '@rental-hub/api-client';
import { DetailHeader, EnumStatusTag, PageCard } from '../../components';
import {
  enumLabel,
  MASTER_LEASE_STATUS,
  RENT_CYCLE,
} from '../../constants/enums';
import { formatAmount, formatDate, formatPercent } from '../../lib/format';
import { TerminateMasterLeaseModal } from './TerminateMasterLeaseModal';
import { DepositTab } from './tabs/DepositTab';
import { ExpensesTab } from './tabs/ExpensesTab';
import { MeterReadingTab } from './tabs/MeterReadingTab';

/** 递增档位展示：第 3 期起 +5%；第 6 期起 +100.00 元 */
function formatEscalations(tiers: MasterLeaseEscalation[] | undefined): string {
  if (!tiers?.length) {
    return '-';
  }
  return [...tiers]
    .sort((a, b) => a.startCycle - b.startCycle)
    .map((tier) =>
      tier.type === 'AMOUNT'
        ? `第 ${tier.startCycle} 期起 +${formatAmount(tier.value)} 元`
        : `第 ${tier.startCycle} 期起 +${formatPercent(tier.value)}`,
    )
    .join('；');
}

export default function MasterLeaseDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const detailQuery = useMasterLeasesControllerGetById(id);
  const lease = detailQuery.data?.data;

  const expensesQuery = useExpensesControllerList({
    masterLeaseId: id,
    pageSize: 1000,
  });
  const expenses = expensesQuery.data?.data?.items ?? [];

  const depositQuery = useMasterLeasesControllerGetDeposit(id);
  const deposit = (depositQuery.data?.data ??
    null) as LandlordDepositDetailDto | null;

  const unpaidExpensesTotal = expenses
    .filter((e) => e.status === 'UNPAID' || e.status === 'PENDING')
    .reduce((sum, e) => sum + (e.totalAmount - e.paidAmount), 0);

  const depositAvailable = deposit
    ? deposit.paidAmount - deposit.deductedAmount - deposit.refundedAmount
    : 0;

  const [terminateMode, setTerminateMode] = useState<
    'terminate' | 'force' | null
  >(null);

  const refetchDetail = () => {
    void detailQuery.refetch();
  };

  const handleTerminateSaved = () => {
    refetchDetail();
    void queryClient.invalidateQueries({
      queryKey: getExpensesControllerListQueryKey({ masterLeaseId: id }),
    });
  };

  if (detailQuery.isLoading) {
    return <Spin style={{ display: 'block', margin: '120px auto' }} />;
  }
  if (!lease) {
    return (
      <Card>
        <Empty description="拿房合同不存在或已被删除" />
      </Card>
    );
  }

  const canTerminate = lease.status !== 'TERMINATED' && !lease.isTerminating;
  // 旧数据可能无该字段，缺省视为抄表结算
  const isMetered = lease.utilityBillingMode !== 'LANDLORD_BILL';

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <DetailHeader
        avatarText={lease.apartment?.name?.[0] ?? '房'}
        title={`${lease.apartment?.name ?? '未命名公寓'} · 房东 ${lease.landlord?.name ?? '-'}`}
        tags={<EnumStatusTag map={MASTER_LEASE_STATUS} value={lease.status} />}
        sub={
          <>
            {formatDate(lease.startDate)} ~ {formatDate(lease.endDate)} · 账期{' '}
            {enumLabel(RENT_CYCLE, lease.rentCycle)} · 整租租金{' '}
            {formatAmount(lease.rentAmount)}
          </>
        }
        actions={
          <Space>
            <Popconfirm
              title="确认终止该合同？"
              onConfirm={() => setTerminateMode('terminate')}
            >
              <Button danger disabled={!canTerminate}>
                终止
              </Button>
            </Popconfirm>
            <Popconfirm
              title="确认强制清退？该操作不可撤销"
              onConfirm={() => setTerminateMode('force')}
            >
              <Tooltip title="租客还在住也强制终止合同，损失计入应付，慎用">
                <Button danger disabled={!canTerminate}>
                  强制清退
                </Button>
              </Tooltip>
            </Popconfirm>
          </Space>
        }
        onBack={() => void navigate(-1)}
      />

      <PageCard>
        <Tabs
          items={[
            {
              key: 'overview',
              label: '概览',
              children: (
                <Descriptions column={3} bordered size="small">
                  <Descriptions.Item label="公寓">
                    {lease.apartment?.name ?? '-'}
                  </Descriptions.Item>
                  <Descriptions.Item label="房东">
                    {lease.landlord?.name ?? '-'}
                  </Descriptions.Item>
                  <Descriptions.Item label="状态">
                    <EnumStatusTag
                      map={MASTER_LEASE_STATUS}
                      value={lease.status}
                    />
                  </Descriptions.Item>
                  <Descriptions.Item label="起止日期">
                    {formatDate(lease.startDate)} ~ {formatDate(lease.endDate)}
                  </Descriptions.Item>
                  <Descriptions.Item label="账期">
                    {enumLabel(RENT_CYCLE, lease.rentCycle)}
                  </Descriptions.Item>
                  <Descriptions.Item label="整租租金">
                    {formatAmount(lease.rentAmount)}
                  </Descriptions.Item>
                  <Descriptions.Item label="付房东押金">
                    {formatAmount(lease.depositAmount)}
                  </Descriptions.Item>
                  {isMetered && (
                    <>
                      <Descriptions.Item label="水费单价">
                        {formatAmount(lease.waterUnitPrice)}
                      </Descriptions.Item>
                      <Descriptions.Item label="电费单价">
                        {formatAmount(lease.powerUnitPrice)}
                      </Descriptions.Item>
                    </>
                  )}
                  {lease.freeRentDays > 0 && (
                    <Descriptions.Item label="免租天数（历史）">
                      {lease.freeRentDays} 天
                    </Descriptions.Item>
                  )}
                  <Descriptions.Item label="起收租日期（计费起点）">
                    {formatDate(lease.rentStartDate)}
                  </Descriptions.Item>
                  <Descriptions.Item label="递增档位">
                    {formatEscalations(lease.escalations)}
                  </Descriptions.Item>
                  <Descriptions.Item label="退房时间">
                    {formatDate(lease.terminatedAt)}
                  </Descriptions.Item>
                  <Descriptions.Item label="创建时间">
                    {formatDate(lease.createdAt)}
                  </Descriptions.Item>
                  <Descriptions.Item label="更新时间">
                    {formatDate(lease.updatedAt)}
                  </Descriptions.Item>
                </Descriptions>
              ),
            },
            {
              key: 'deposit',
              label: '押金',
              children: <DepositTab masterLeaseId={id} />,
            },
            ...(isMetered
              ? [
                  {
                    key: 'meter',
                    label: '总表抄表',
                    children: <MeterReadingTab masterLeaseId={id} />,
                  },
                ]
              : []),
            {
              key: 'expenses',
              label: '应付记录',
              children: (
                <ExpensesTab
                  masterLeaseId={id}
                  utilityBillingMode={lease.utilityBillingMode}
                />
              ),
            },
          ]}
        />
      </PageCard>

      <TerminateMasterLeaseModal
        open={terminateMode !== null}
        mode={terminateMode ?? 'terminate'}
        masterLeaseId={id}
        amountsLoading={expensesQuery.isLoading || depositQuery.isLoading}
        unpaidExpensesTotal={unpaidExpensesTotal}
        depositAvailable={depositAvailable}
        onClose={() => setTerminateMode(null)}
        onSaved={handleTerminateSaved}
      />
    </Space>
  );
}
