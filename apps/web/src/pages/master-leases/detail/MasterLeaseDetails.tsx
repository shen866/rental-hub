import { Button, Card, Tag, Toast } from 'antd-mobile';
import { StopOutline } from 'antd-mobile-icons';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  useMasterLeasesControllerGetDeposit,
  useMasterLeasesControllerTakeOver,
  useMasterLeasesControllerPlanExit,
  type MasterLease,
} from '@rental-hub/api-client';
import { mobileStatusColor } from '../../../lib/status-color';
import ContractCheckouts from '../../checkouts/ContractCheckouts';
import { useAuth } from '../../../auth/AuthContext';
import ContractDepositRecords from '../../deposits/ContractDepositRecords';
import DescriptionList from '../../../components/DescriptionList/DescriptionList';
import { formatDate, formatMoney, getErrorMessage } from '../../../lib/format';
import {
  landlordDepositStatusLabels,
  masterLeaseStatusLabels,
  masterLeasePerformanceLabels,
  masterLeaseExitLabels,
  masterLeaseExitMethods,
  rentCycleLabels,
} from '../../../lib/labels';
import { hasPermission } from '../../../lib/permissions';
import ReturnApartmentButton from './ReturnApartmentButton';
import HandoverArchive from './HandoverArchive';
import MasterLeaseTerminationPopup from './MasterLeaseTerminationPopup';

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
}: {
  lease: MasterLease;
  isCurrent: boolean;
}) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [terminateVisible, setTerminateVisible] = useState(false);
  const canTerminate =
    hasPermission(user, 'master_lease:exit') &&
    (lease.isTerminating || (isCurrent && lease.exitMethod !== 'RETURN'));
  const canReturn =
    isCurrent &&
    !lease.isTerminating &&
    lease.exitMethod !== 'HANDOVER' &&
    lease.status !== 'TERMINATED' &&
    hasPermission(user, 'master_lease:manage');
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
  const plan = useMasterLeasesControllerPlanExit({ mutation: onMutation });
  const canPlan =
    isCurrent &&
    !lease.isTerminating &&
    hasPermission(user, 'master_lease:exit');
  const canTakeOver =
    isCurrent &&
    lease.performanceStatus === 'AWAITING_TAKEOVER' &&
    !lease.exitMethod &&
    hasPermission(user, 'master_lease:manage');
  const status = lease.status;
  const statusLabel = masterLeaseStatusLabels[lease.status];
  const terminationLabel = lease.isTerminating ? '查看清退进度' : '办理交割';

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
            ...(lease.terminatedAt
              ? [{ label: '退出日期', value: formatDate(lease.terminatedAt) }]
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
                <span className="flex flex-wrap items-center gap-2">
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
        {(hasDeposit ||
          canTerminate ||
          canReturn ||
          canPlan ||
          canTakeOver) && (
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
            {canPlan &&
              (lease.exitMethod ? (
                <Button
                  size="small"
                  disabled={plan.isPending}
                  onClick={() =>
                    plan.mutate({ id: lease.id, data: { method: 'CANCEL' } })
                  }
                >
                  取消退出计划
                </Button>
              ) : (
                <>
                  <Button
                    size="small"
                    disabled={plan.isPending}
                    onClick={() =>
                      plan.mutate({ id: lease.id, data: { method: 'RETURN' } })
                    }
                  >
                    计划交还房东
                  </Button>
                  <Button
                    size="small"
                    disabled={plan.isPending}
                    onClick={() =>
                      plan.mutate({
                        id: lease.id,
                        data: { method: 'HANDOVER' },
                      })
                    }
                  >
                    计划带租约交割
                  </Button>
                </>
              ))}
            {canReturn && <ReturnApartmentButton id={lease.id} />}
            {canTerminate && (
              <Button
                size="small"
                color="danger"
                fill="outline"
                onClick={() => setTerminateVisible(true)}
              >
                <StopOutline aria-hidden="true" />
                {terminationLabel}
              </Button>
            )}
          </div>
        )}
      </Card>
      {lease.exitMethod === 'HANDOVER' &&
        lease.exitProgress === 'COMPLETED' && <HandoverArchive id={lease.id} />}
      <ContractCheckouts contract={{ masterLeaseId: lease.id }} />
      {canTerminate && (
        <MasterLeaseTerminationPopup
          lease={lease}
          visible={terminateVisible}
          onClose={() => setTerminateVisible(false)}
          canView
          onSuccess={() => queryClient.invalidateQueries()}
        />
      )}
    </>
  );
}
