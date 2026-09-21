import { useState } from 'react';
import {
  App,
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
  useMasterLeasesControllerActivate,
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
  LEASE_STATUS,
  RENT_CYCLE,
  UTILITY_BILLING_MODE,
} from '../../constants/enums';
import { formatAmount, formatDate, formatPercent } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';
import { RenewMasterLeaseModal } from './RenewMasterLeaseModal';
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
  const { message } = App.useApp();
  const showError = useErrorMessage();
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

  const [renewOpen, setRenewOpen] = useState(false);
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

  const activateMutation = useMasterLeasesControllerActivate({
    mutation: {
      onSuccess: () => {
        message.success('合同已激活');
        refetchDetail();
      },
      onError: showError,
    },
  });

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

  const isDraft = lease.status === 'DRAFT';
  const isActive = lease.status === 'ACTIVE';
  // 旧数据可能无该字段，缺省视为抄表结算
  const isMetered = lease.utilityBillingMode !== 'LANDLORD_BILL';

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <DetailHeader
        avatarText={lease.apartment?.name?.[0] ?? '房'}
        title={`${lease.apartment?.name ?? '未命名公寓'} · 房东 ${lease.landlord?.name ?? '-'}`}
        tags={<EnumStatusTag map={LEASE_STATUS} value={lease.status} />}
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
              title="确认激活该拿房合同？"
              onConfirm={() => activateMutation.mutate({ id })}
            >
              <Button
                type="primary"
                disabled={!isDraft}
                loading={activateMutation.isPending}
              >
                激活
              </Button>
            </Popconfirm>
            <Button disabled={!isActive} onClick={() => setRenewOpen(true)}>
              续租
            </Button>
            <Popconfirm
              title="确认终止该合同？"
              onConfirm={() => setTerminateMode('terminate')}
            >
              <Button danger disabled={!isActive}>
                终止
              </Button>
            </Popconfirm>
            <Popconfirm
              title="确认强制清退？该操作不可撤销"
              onConfirm={() => setTerminateMode('force')}
            >
              <Tooltip title="租客还在住也强制终止合同，损失计入应付，慎用">
                <Button danger disabled={!isActive}>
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
                    <EnumStatusTag map={LEASE_STATUS} value={lease.status} />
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
                  <Descriptions.Item label="水电结算方式">
                    {enumLabel(UTILITY_BILLING_MODE, lease.utilityBillingMode)}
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
                  <Descriptions.Item label="免租天数">
                    {lease.freeRentDays ?? 0} 天
                  </Descriptions.Item>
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
            {
              key: 'meter',
              label: '总表抄表',
              children: isMetered ? (
                <MeterReadingTab
                  masterLeaseId={id}
                  onRecorded={() => {
                    void queryClient.invalidateQueries({
                      queryKey: getExpensesControllerListQueryKey({
                        masterLeaseId: id,
                      }),
                    });
                  }}
                />
              ) : (
                <Empty description="该合同为房东直缴，无需抄表；水电在「应付记录」中按房东账单录入" />
              ),
            },
            {
              key: 'expenses',
              label: '应付记录',
              children: (
                <ExpensesTab
                  masterLeaseId={id}
                  utilityBillingMode={lease.utilityBillingMode}
                  masterLeaseLabel={`${lease.apartment?.name ?? '未命名公寓'} · 房东 ${lease.landlord?.name ?? '-'}`}
                />
              ),
            },
          ]}
        />
      </PageCard>

      <RenewMasterLeaseModal
        open={renewOpen}
        lease={lease}
        onClose={() => setRenewOpen(false)}
        onSaved={refetchDetail}
      />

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
