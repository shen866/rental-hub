import { confirmDeletion } from '../../../lib/confirm-deletion';
import ApartmentExitButton from './ApartmentExitButton';
import { Button, Card, Tag, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import {
  useMasterLeasesControllerGetDeposit,
  useMasterLeasesControllerRemove,
  useMasterLeasesControllerTakeOver,
  type MasterLease,
} from '@rental-hub/api-client';
import { mobileStatusColor } from '../../../lib/status-color';
import ContractCheckouts from '../../checkouts/ContractCheckouts';
import { useAuth } from '../../../auth/AuthContext';
import ContractDepositRecords from '../../deposits/ContractDepositRecords';
import DescriptionList from '../../../components/DescriptionList/DescriptionList';
import {
  formatDateTime,
  formatDate,
  formatMoney,
  getErrorMessage,
} from '../../../lib/format';
import {
  landlordDepositStatusLabels,
  masterLeaseStatusLabels,
  masterLeasePerformanceLabels,
  masterLeaseExitLabels,
  masterLeaseExitMethods,
  rentCycleLabels,
} from '../../../lib/labels';
import { hasPermission } from '../../../lib/permissions';
import HandoverArchive from './HandoverArchive';

/** 按生效周期展示合同约定的租金递增档位。 */
function formatEscalations(lease: MasterLease) {
  if (!lease.escalations?.length) return '无';
  return [...lease.escalations]
    .sort((left, right) => left.startCycle - right.startCycle)
    .map((step) =>
      step.type === 'RATE'
        ? `第 ${step.startCycle} 期起 +${step.value * 100}%`
        : `第 ${step.startCycle} 期起 +${formatMoney(step.value)}`,
    )
    .join('；');
}

/** 在公寓内展示所选合同条款、押金和办理入口。 */
export default function MasterLeaseDetails({
  lease,
  isCurrent,
  embedded = false,
  onDeleted,
}: {
  lease: MasterLease;
  isCurrent: boolean;
  embedded?: boolean;
  onDeleted?: () => void | Promise<void>;
}) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canExit =
    isCurrent &&
    !lease.isTerminating &&
    hasPermission(user, 'master_lease:exit');
  const hasDeposit = lease.depositAmount > 0;
  const depositQuery = useMasterLeasesControllerGetDeposit(lease.id, {
    query: { enabled: hasDeposit },
  });
  const deposit = depositQuery.data?.data || undefined;
  const depositStatus = deposit?.status;
  const onMutation = {
    onSuccess: () => queryClient.invalidateQueries(),
    onError: (error: Error) => Toast.show(getErrorMessage(error)),
  };
  const takeover = useMasterLeasesControllerTakeOver({ mutation: onMutation });
  const remove = useMasterLeasesControllerRemove({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '拿房合同已删除' });
        await onDeleted?.();
        await queryClient.invalidateQueries();
      },
      onError: onMutation.onError,
    },
  });
  const canDelete = hasPermission(user, 'data:purge');
  const canTakeOver =
    isCurrent &&
    lease.performanceStatus === 'AWAITING_TAKEOVER' &&
    !lease.exitMethod &&
    hasPermission(user, 'master_lease:manage');
  const hasCardActions = hasDeposit || canExit || canTakeOver;
  const deleteInActionRow = embedded && hasCardActions;
  const status = lease.status;
  const statusLabel = masterLeaseStatusLabels[lease.status];

  async function handleDelete() {
    if (remove.isPending) return;
    if (
      await confirmDeletion(
        `永久删除 ${formatDate(lease.startDate)} 起始的拿房合同？`,
        '下属租约及续租换房后续合同、账单、收付款、押金和退出记录将一起删除，无法恢复。',
      )
    )
      remove.mutate({ id: lease.id });
  }

  const deleteButton = canDelete && (
    <Button
      size={deleteInActionRow ? 'small' : 'middle'}
      color="danger"
      fill="solid"
      block={!deleteInActionRow}
      className={embedded && !deleteInActionRow ? 'mt-3' : undefined}
      loading={remove.isPending}
      disabled={remove.isPending}
      onClick={() => void handleDelete()}
    >
      删除合同
    </Button>
  );

  return (
    <>
      <Card
        extra={
          <Tag
            className="status-tag"
            color={mobileStatusColor(status)}
            fill="outline"
          >
            {statusLabel ?? status}
          </Tag>
        }
        className="card-frame"
        headerClassName="section-heading"
        title={<h2>{isCurrent ? '当前合同' : '历史合同'}</h2>}
      >
        <DescriptionList
          className="md:[:root_&]:grid-cols-2 md:[&>div]:py-2 md:[&>div]:[border-bottom:1px_solid_var(--line)]
            [&>:first-child]:col-span-full [&>:last-child]:col-span-full"
          items={[
            {
              label: '合同起止',
              value: `${formatDate(lease.startDate)} 至 ${formatDate(lease.endDate)}`,
            },
            {
              label: '履约阶段',
              value: masterLeasePerformanceLabels[lease.performanceStatus],
            },
            {
              label: '实际接管日',
              value: lease.takenOverAt ? formatDate(lease.takenOverAt) : '—',
            },
            {
              label: '退出办理',
              value: masterLeaseExitLabels[lease.exitProgress],
            },
            ...(lease.exitMethod
              ? [
                  {
                    label: '退出方式',
                    value: masterLeaseExitMethods[lease.exitMethod],
                  },
                ]
              : []),
            ...(lease.exitIncome != null
              ? [
                  {
                    label: '退出结算收入',
                    value: formatMoney(lease.exitIncome),
                  },
                  {
                    label: '退出结算支出',
                    value: formatMoney(lease.exitExpense ?? 0),
                  },
                ]
              : []),
            ...(lease.terminatedAt
              ? [
                  {
                    label: '退出时间',
                    value: formatDateTime(lease.terminatedAt),
                  },
                ]
              : []),
            { label: '房东', value: lease.landlord?.name ?? '—' },
            {
              label: '租金周期',
              value: rentCycleLabels[lease.rentCycle] ?? lease.rentCycle,
            },
            { label: '每期租金', value: formatMoney(lease.rentAmount) },
            { label: '每月付款日', value: `${lease.paymentDay} 日` },
            {
              label: '付房东押金',
              value: (
                <span className="inline-flex flex-wrap items-center justify-end gap-2">
                  {formatMoney(lease.depositAmount)}
                  {hasDeposit && (
                    <Tag
                      className="status-tag"
                      color={mobileStatusColor(depositStatus ?? '')}
                      fill="outline"
                    >
                      {(depositStatus &&
                        landlordDepositStatusLabels[depositStatus]) ||
                        (depositQuery.isPending ? '读取中' : '状态未知')}
                    </Tag>
                  )}
                </span>
              ),
            },
            {
              label: '起收租日期',
              value: formatDate(lease.rentStartDate ?? lease.startDate),
            },
            { label: '租金递增', value: formatEscalations(lease) },
          ]}
        />
        {hasCardActions && (
          <div className="card-actions">
            {hasDeposit && (
              <ContractDepositRecords
                deposits={deposit ? [deposit] : []}
                loading={depositQuery.isLoading}
                error={depositQuery.error}
                onRetry={() => void depositQuery.refetch()}
              />
            )}
            {canTakeOver && (
              <Button
                size="small"
                loading={takeover.isPending}
                onClick={() => takeover.mutate({ id: lease.id })}
              >
                确认已接管
              </Button>
            )}
            {canExit && <ApartmentExitButton id={lease.id} />}
            {deleteInActionRow && deleteButton}
          </div>
        )}
        {embedded && !deleteInActionRow && deleteButton}
      </Card>
      {lease.exitMethod === 'HANDOVER' &&
        lease.exitProgress === 'COMPLETED' && <HandoverArchive id={lease.id} />}
      <ContractCheckouts contract={{ masterLeaseId: lease.id }} />
      {!embedded && deleteButton}
    </>
  );
}
