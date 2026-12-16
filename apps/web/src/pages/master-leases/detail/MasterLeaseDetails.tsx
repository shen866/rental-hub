import ActionCard from '../../../components/ActionCard';
import { useState } from 'react';
import usePopupTarget from '../../../hooks/usePopupTarget';
import MasterLeaseTermsTask from './MasterLeaseTermsTask';
import { confirmDeletion } from '../../../lib/confirm-deletion';
import ApartmentExitPopup from './ApartmentExitPopup';
import PropertyActions from '../../apartments/detail/PropertyActions';
import { Card, Dialog, Tag, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import {
  useMasterLeasesControllerGetDeposit,
  useMasterLeasesControllerCancelAmendment,
  type MasterLeaseRentChangeRecord,
  useMasterLeasesControllerRemove,
  useMasterLeasesControllerTakeOver,
  type MasterLease,
} from '@rental-hub/api-client';
import { rentAmountLabels } from '../rent-amount-label';
import { mobileStatusColor } from '../../../lib/status-color';
import ContractCheckouts from '../../checkouts/ContractCheckouts';
import { useAuth } from '../../../auth/AuthContext';
import ContractDepositRecords from '../../deposits/ContractDepositRecords';
import DescriptionList from '../../../components/DescriptionList/DescriptionList';
import {
  businessToday,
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
function formatEscalations(escalations: MasterLease['escalations']) {
  if (!escalations?.length) return '无';
  return [...escalations]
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
  onDeleted,
}: {
  lease: MasterLease;
  isCurrent: boolean;
  onDeleted?: () => void | Promise<void>;
}) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [panel, setPanel] = useState<'deposit' | 'exit'>();
  const [editing, setEditing] = useState<
    'correct' | 'amend' | MasterLeaseRentChangeRecord | null
  >(null);
  const [task, transition] = usePopupTarget(editing);
  const canCorrect =
    !lease.isTerminating &&
    hasPermission(user, 'master_lease:manage') &&
    hasPermission(user, 'expense:adjust');
  const activeChanges = lease.rentChanges?.filter(
    (change) => !change.cancelledAt,
  );
  const nextEndChange = activeChanges?.find(
    (entry) => entry.effectiveDate > businessToday() && entry.previousEndDate,
  );
  const currentEnd = nextEndChange?.previousEndDate ?? lease.endDate;
  const effectiveChanges = activeChanges?.filter(
    (entry) => entry.effectiveDate <= businessToday(),
  );
  const currentRentStart =
    effectiveChanges?.findLast((entry) => entry.rentStartDate)?.rentStartDate ??
    lease.rentStartDate ??
    lease.startDate;
  const currentEscalations =
    effectiveChanges?.findLast((entry) => entry.escalations !== undefined)
      ?.escalations ?? lease.escalations;
  const rentRecord = effectiveChanges?.findLast(
    (entry) => entry.rentAmount !== undefined,
  );
  const currentCycle =
    effectiveChanges?.findLast((entry) => entry.rentCycle)?.rentCycle ??
    lease.rentCycle;
  const rentCycle =
    effectiveChanges?.findLast(
      (entry) =>
        entry.rentCycle &&
        rentRecord &&
        entry.effectiveDate <= rentRecord.effectiveDate,
    )?.rentCycle ?? lease.rentCycle;
  const months = { MONTHLY: 1, QUARTERLY: 3, YEARLY: 12 };
  const currentRent =
    ((rentRecord?.rentAmount ?? lease.rentAmount) * months[currentCycle]) /
    months[rentCycle];
  const currentDeposit =
    effectiveChanges?.findLast((entry) => entry.depositAmount !== undefined)
      ?.depositAmount ?? lease.depositAmount;
  const currentPaymentDay =
    effectiveChanges?.findLast((entry) => entry.paymentDay !== undefined)
      ?.paymentDay ?? lease.paymentDay;
  const canAmend =
    !lease.isTerminating &&
    hasPermission(user, 'master_lease:manage') &&
    lease.status === 'ACTIVE' &&
    lease.performanceStatus === 'OPERATING';
  const canExit =
    isCurrent &&
    !lease.isTerminating &&
    hasPermission(user, 'master_lease:exit');
  const hasDeposit = currentDeposit > 0 || lease.depositAmount > 0;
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
  const cancel = useMasterLeasesControllerCancelAmendment({
    mutation: {
      ...onMutation,
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '变更已撤销' });
        await queryClient.invalidateQueries();
      },
    },
  });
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
  const status = lease.status;
  const statusLabel = masterLeaseStatusLabels[lease.status];

  /** 二次确认后按所选变更版本撤销。 */
  async function handleCancel(change: MasterLeaseRentChangeRecord) {
    if (
      !(await Dialog.confirm({
        title: '撤销待生效变更',
        content: `撤销原定 ${formatDate(change.effectiveDate)} 生效的变更？后续按仍有效的合同条款办理。`,
        confirmText: '撤销变更',
      }))
    )
      return;
    cancel.mutate({
      id: lease.id,
      amendmentId: change.id,
      data: { revision: change.revision ?? 0 },
    });
  }

  /** 确认关联数据的删除范围后再发起删除。 */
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

  return (
    <>
      <PropertyActions
        primary
        label="合同操作"
        pending={takeover.isPending || remove.isPending}
        actions={[
          canTakeOver && {
            text: '确认已接管',
            run: () => takeover.mutate({ id: lease.id }),
          },
          hasDeposit && { text: '押金记录', run: () => setPanel('deposit') },
          canAmend && { text: '协商变更', run: () => setEditing('amend') },
          canCorrect && { text: '更正录入', run: () => setEditing('correct') },
          canExit && {
            text: '退出公寓',
            danger: true,
            run: () => setPanel('exit'),
          },
          canDelete && {
            text: '删除合同',
            danger: true,
            run: () => void handleDelete(),
          },
        ]}
      />
      {hasDeposit && (
        <ContractDepositRecords
          visible={panel === 'deposit'}
          onClose={() => setPanel(undefined)}
          deposits={deposit ? [deposit] : []}
          loading={depositQuery.isLoading}
          error={depositQuery.error}
          onRetry={() => void depositQuery.refetch()}
        />
      )}
      {canExit && (
        <ApartmentExitPopup
          id={lease.id}
          open={panel === 'exit'}
          onClose={() => setPanel(undefined)}
        />
      )}
      {task && (
        <MasterLeaseTermsTask
          lease={lease}
          originalEnd={
            activeChanges?.find((entry) => entry.previousEndDate !== undefined)
              ?.previousEndDate ?? lease.endDate
          }
          key={typeof task === 'object' ? task.id : task}
          mode={task === 'correct' ? 'correct' : 'amend'}
          pending={typeof task === 'object' ? task : undefined}
          transition={transition}
          onClose={() => setEditing(null)}
        />
      )}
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
        title={<h2>{isCurrent ? '当前拿房合同' : '历史合同'}</h2>}
      >
        <div className="flex flex-wrap items-start gap-x-8 gap-y-3 tabular-nums border-0 border-b border-solid border-line pb-4 mb-2 md:mb-4">
          <div className="grow basis-full md:basis-auto">
            <span className="metric-label">合同起止</span>
            <span className="metric-value">
              <span className="whitespace-nowrap">
                {formatDate(lease.startDate)}
              </span>{' '}
              至{' '}
              <span className="whitespace-nowrap">
                {formatDate(currentEnd)}
              </span>
            </span>
          </div>
          <div className="grow">
            <span className="metric-label">
              {rentAmountLabels[currentCycle]}
            </span>
            <span className="metric-value whitespace-nowrap">
              {formatMoney(currentRent)}
            </span>
          </div>
          <div className="grow">
            <span className="metric-label">付房东押金</span>
            <div className="flex flex-wrap items-center gap-2">
              <span className="metric-value whitespace-nowrap">
                {formatMoney(currentDeposit)}
              </span>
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
            </div>
          </div>
        </div>
        <DescriptionList
          desktopColumns={3}
          className="tabular-nums"
          items={[
            { label: '房东', value: lease.landlord?.name ?? '—' },
            { label: '每月付款日', value: `${currentPaymentDay} 日` },
            { label: '起收租日期', value: formatDate(currentRentStart) },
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
            {
              label: '租金递增',
              fullWidth: !!currentEscalations?.length,
              value: formatEscalations(currentEscalations),
            },
          ]}
        />
        {(Boolean(lease.rentChanges?.length) ||
          Boolean(lease.rentCorrections?.length)) && (
          <section>
            <h3>合同变更记录</h3>
            {lease.rentChanges?.map((change) => (
              <div className="record-row" key={change.id}>
                <ActionCard
                  className="[--adm-card-padding-inline:0] [--adm-card-body-padding-block:0]"
                  aria-label={`${formatDate(change.effectiveDate)} 起的合同变更 · ${change.reason}`}
                  actions={
                    canAmend &&
                    !change.cancelledAt &&
                    change.effectiveDate > businessToday() &&
                    (!lease.nextBillingDate ||
                      change.effectiveDate >=
                        lease.nextBillingDate.slice(0, 10))
                      ? [
                          {
                            key: 'edit',
                            text: '更正变更',
                            disabled: cancel.isPending,
                            onClick: () => setEditing(change),
                          },
                          {
                            key: 'cancel',
                            text: '撤销变更',
                            danger: true,
                            disabled: cancel.isPending,
                            onClick: () => void handleCancel(change),
                          },
                        ]
                      : []
                  }
                >
                  <div className="record-title">
                    协商变更 · {formatDate(change.effectiveDate)} 起
                    {change.cancelledAt
                      ? ' · 已撤销'
                      : change.effectiveDate > businessToday()
                        ? ' · 待生效'
                        : ''}
                    {!change.cancelledAt && change.correctedAt && ' · 已更正'}
                  </div>
                  <p className="meta-text">
                    {change.reason}
                    {change.rentAmount !== undefined &&
                      ` · ${change.rentCycle ? rentAmountLabels[change.rentCycle] : '租金'} ${formatMoney(change.rentAmount)}`}
                    {change.depositAmount !== undefined &&
                      ` · 押金 ${formatMoney(change.depositAmount)}`}
                    {change.rentCycle &&
                      change.rentAmount === undefined &&
                      ` · ${rentCycleLabels[change.rentCycle]}`}
                    {change.endDate &&
                      ` · 到期日 ${formatDate(change.endDate)}`}
                    {change.rentStartDate &&
                      ` · 起收租日 ${formatDate(change.rentStartDate)}`}
                    {change.escalations &&
                      ` · 递增档位 ${formatEscalations(change.escalations)}`}
                    {change.paymentDay !== undefined &&
                      ` · 付款日 ${change.paymentDay} 日`}
                  </p>
                </ActionCard>
              </div>
            ))}
            {lease.rentCorrections?.map((entry) => (
              <div className="record-row" key={entry.createdAt}>
                <div className="record-title">
                  录入更正 · {formatDateTime(entry.createdAt)}
                </div>
                {entry.before !== entry.after && (
                  <p className="meta-text">
                    租金基数 {formatMoney(entry.before)} →{' '}
                    {formatMoney(entry.after)}
                  </p>
                )}
                {entry.depositAmount !== undefined &&
                  entry.previousDepositAmount !== entry.depositAmount && (
                    <p className="meta-text">
                      押金 {formatMoney(entry.previousDepositAmount)} →{' '}
                      {formatMoney(entry.depositAmount)}
                    </p>
                  )}
                {entry.rentCycle &&
                  entry.previousRentCycle !== entry.rentCycle && (
                    <p className="meta-text">
                      付款周期 {rentCycleLabels[entry.previousRentCycle ?? '']}{' '}
                      → {rentCycleLabels[entry.rentCycle]}
                    </p>
                  )}
                {entry.endDate && entry.previousEndDate !== entry.endDate && (
                  <p className="meta-text">
                    到期日 {formatDate(entry.previousEndDate)} →{' '}
                    {formatDate(entry.endDate)}
                  </p>
                )}
                {entry.startDate &&
                  entry.previousStartDate !== entry.startDate && (
                    <p className="meta-text">
                      起租日 {formatDate(entry.previousStartDate)} →{' '}
                      {formatDate(entry.startDate)}
                    </p>
                  )}
                {entry.rentStartDate && (
                  <p className="meta-text">
                    起收租日 {formatDate(entry.previousRentStartDate)} →{' '}
                    {formatDate(entry.rentStartDate)}
                  </p>
                )}
                {entry.previousEscalations && (
                  <p className="meta-text">
                    递增档位 {formatEscalations(entry.previousEscalations)} →{' '}
                    {formatEscalations(entry.escalations ?? [])}
                  </p>
                )}
                {entry.previousPaymentDay !== entry.paymentDay && (
                  <p className="meta-text">
                    付款日 {entry.previousPaymentDay} 日 → {entry.paymentDay} 日
                  </p>
                )}
                <p className="meta-text">{entry.reason}</p>
              </div>
            ))}
          </section>
        )}
      </Card>
      {lease.exitMethod === 'HANDOVER' &&
        lease.exitProgress === 'COMPLETED' && <HandoverArchive id={lease.id} />}
      <ContractCheckouts contract={{ masterLeaseId: lease.id }} />
    </>
  );
}
