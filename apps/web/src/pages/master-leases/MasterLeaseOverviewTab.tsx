import { useState } from 'react';
import {
  Alert,
  App,
  Button,
  Descriptions,
  Empty,
  Popconfirm,
  Space,
  Spin,
  Tooltip,
} from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import {
  getApartmentsControllerListQueryKey,
  getExpensesControllerListQueryKey,
  getLeasesControllerListQueryKey,
  getMasterLeasesControllerGetByIdQueryKey,
  getMasterLeasesControllerGetDepositQueryKey,
  getMasterLeasesControllerGetLatestTerminationTaskQueryKey,
  getMasterLeasesControllerListQueryKey,
  useExpensesControllerList,
  useMasterLeasesControllerActivate,
  useMasterLeasesControllerGetById,
  useMasterLeasesControllerGetDeposit,
  useMasterLeasesControllerGetLatestTerminationTask,
} from '@rental-hub/api-client';
import type {
  LandlordDepositDetailDto,
  MasterLease,
  MasterLeaseEscalation,
} from '@rental-hub/api-client';
import { EnumStatusTag } from '../../components';
import {
  enumLabel,
  MASTER_LEASE_STATUS,
  RENT_CYCLE,
  UTILITY_BILLING_MODE,
} from '../../constants/enums';
import { formatAmount, formatDate, formatPercent } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';
import { MasterLeaseTerminationTaskPanel } from './MasterLeaseTerminationTaskPanel';
import { RenewMasterLeaseModal } from './RenewMasterLeaseModal';
import { TerminateMasterLeaseModal } from './TerminateMasterLeaseModal';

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

/** 合同概览描述列表：纯展示 */
function LeaseDescriptions({ lease }: { lease: MasterLease }) {
  // 旧数据可能无该字段，缺省视为抄表结算
  const isMetered = lease.utilityBillingMode !== 'LANDLORD_BILL';
  return (
    <Descriptions column={{ xs: 1, sm: 2, md: 3 }} bordered size="small">
      <Descriptions.Item label="公寓">
        {lease.apartment?.name ?? '-'}
      </Descriptions.Item>
      <Descriptions.Item label="房东">
        {lease.landlord?.name ?? '-'}
      </Descriptions.Item>
      <Descriptions.Item label="状态">
        <EnumStatusTag map={MASTER_LEASE_STATUS} value={lease.status} />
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
  );
}

/** 公寓详情「拿房合同」页签：合同概览与激活/续租/终止等生命周期操作 */
export function MasterLeaseOverviewTab({
  leaseId,
  onChanged,
}: {
  leaseId: string;
  /** 合同状态变化后通知宿主刷新（合同列表/概览链接等） */
  onChanged?: () => void;
}) {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();

  const detailQuery = useMasterLeasesControllerGetById(leaseId);
  const lease = detailQuery.data?.data as MasterLease | undefined;

  const expensesQuery = useExpensesControllerList({
    masterLeaseId: leaseId,
    pageSize: 1000,
  });
  const expenses = expensesQuery.data?.data?.items ?? [];

  const depositQuery = useMasterLeasesControllerGetDeposit(leaseId);
  const deposit = (depositQuery.data?.data ??
    null) as LandlordDepositDetailDto | null;

  const latestTaskQuery = useMasterLeasesControllerGetLatestTerminationTask(
    leaseId,
    { query: { enabled: lease?.status === 'TERMINATING' } },
  );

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
  const [taskId, setTaskId] = useState<string | null>(null);
  const activeTaskId = taskId ?? latestTaskQuery.data?.data?.taskId ?? null;

  const refetchDetail = () => {
    void detailQuery.refetch();
  };

  const handleTerminateSaved = () => {
    refetchDetail();
    onChanged?.();
    void queryClient.invalidateQueries({
      queryKey: getExpensesControllerListQueryKey({ masterLeaseId: leaseId }),
    });
  };

  const handleTaskSettled = () => {
    refetchDetail();
    onChanged?.();
    void queryClient.invalidateQueries({
      queryKey: getMasterLeasesControllerGetByIdQueryKey(leaseId),
    });
    void queryClient.invalidateQueries({
      queryKey: getMasterLeasesControllerListQueryKey(),
    });
    void queryClient.invalidateQueries({
      queryKey: getMasterLeasesControllerGetDepositQueryKey(leaseId),
    });
    void queryClient.invalidateQueries({
      queryKey:
        getMasterLeasesControllerGetLatestTerminationTaskQueryKey(leaseId),
    });
    void queryClient.invalidateQueries({
      queryKey: getExpensesControllerListQueryKey({ masterLeaseId: leaseId }),
    });
    void queryClient.invalidateQueries({
      queryKey: getLeasesControllerListQueryKey(),
    });
    void queryClient.invalidateQueries({
      queryKey: getApartmentsControllerListQueryKey(),
    });
  };

  const activateMutation = useMasterLeasesControllerActivate({
    mutation: {
      onSuccess: () => {
        message.success('合同已激活');
        refetchDetail();
        onChanged?.();
      },
      onError: showError,
    },
  });

  if (detailQuery.isLoading) {
    return <Spin style={{ display: 'block', margin: '80px auto' }} />;
  }
  if (!lease) {
    return <Empty description="拿房合同不存在或已被删除" />;
  }

  const isDraft = lease.status === 'DRAFT';
  const isActive = lease.status === 'ACTIVE';

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Space
        style={{
          display: 'flex',
          justifyContent: 'flex-end',
          flexWrap: 'wrap',
        }}
      >
        <Popconfirm
          title="确认激活该拿房合同？"
          onConfirm={() => activateMutation.mutate({ id: leaseId })}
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

      <LeaseDescriptions lease={lease} />

      {lease.status === 'TERMINATING' && !activeTaskId ? (
        <Alert
          type="info"
          showIcon
          message="合同终止中"
          description="强制清退任务执行期间公寓仍被占用，不能续租或签订新合同。"
        />
      ) : null}

      {activeTaskId ? (
        <MasterLeaseTerminationTaskPanel
          taskId={activeTaskId}
          onSettled={handleTaskSettled}
        />
      ) : null}

      <RenewMasterLeaseModal
        open={renewOpen}
        lease={lease}
        onClose={() => setRenewOpen(false)}
        onSaved={() => {
          refetchDetail();
          onChanged?.();
        }}
      />

      <TerminateMasterLeaseModal
        open={terminateMode !== null}
        mode={terminateMode ?? 'terminate'}
        masterLeaseId={leaseId}
        amountsLoading={expensesQuery.isLoading || depositQuery.isLoading}
        unpaidExpensesTotal={unpaidExpensesTotal}
        depositAvailable={depositAvailable}
        onClose={() => setTerminateMode(null)}
        onSaved={handleTerminateSaved}
        onForceAccepted={(acceptedTaskId) => {
          setTaskId(acceptedTaskId);
        }}
      />
    </Space>
  );
}
