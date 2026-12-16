import LeaseRentChange from './LeaseRentChange';
import usePopupTarget from '../../../../hooks/usePopupTarget';
import { useBusinessNavigate } from '../../../../lib/businessRoutes';
import { useState } from 'react';
import { useAuth } from '../../../../auth/AuthContext';
import { hasPermission } from '../../../../lib/permissions';
import LeaseTermsForm from './LeaseTermsForm';
import { correctionChanges } from './lease-correction-fields';
import { Button, Card, Dialog, Tag, Toast, SwipeAction } from 'antd-mobile';
import {
  useLeasesControllerCancelAmendment,
  type LeaseDetailResponseDto,
  type LeaseRentChangeRecord,
} from '@rental-hub/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { mobileStatusColor } from '../../../../lib/status-color';
import DescriptionList from '../../../../components/DescriptionList/DescriptionList';
import { leaseStatusLabels, rentCycleLabels } from '../../../../lib/labels';
import {
  businessToday,
  getErrorMessage,
  formatDate,
  formatDateTime,
  formatMoney,
} from '../../../../lib/format';
import { leaseContractFeeItems } from '../lease-contract-fee-items';

/** 展示租期、付款约定、合同费用与变更记录。 */
export default function LeaseContractInfoSection({
  lease,
}: {
  lease: LeaseDetailResponseDto;
}) {
  const navigate = useBusinessNavigate();
  const { user } = useAuth();
  const client = useQueryClient();
  const [editing, setEditing] = useState<
    'edit' | 'term' | 'deposit' | 'amend' | LeaseRentChangeRecord | null
  >(null);
  const [task, transition] = usePopupTarget(editing);
  const cancel = useLeasesControllerCancelAmendment({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '变更已撤销' });
        await client.invalidateQueries();
      },
      onError: (error) => Toast.show(getErrorMessage(error)),
    },
  });
  const canManage = hasPermission(user, 'lease:manage');
  const canAmend =
    canManage &&
    lease.status === 'ACTIVE' &&
    lease.canSettle &&
    (!lease.endDate || lease.endDate.slice(0, 10) >= businessToday()) &&
    lease.importHandover?.managementStatus !== 'STAGED';
  const pendingFees = lease.rentChanges?.some(
    (c) => !c.cancelledAt && c.effectiveDate > businessToday(),
  );
  const signedEndDate =
    lease.signedEndDate ?? lease.originalEndDate ?? lease.endDate;

  async function handleCancel(change: LeaseRentChangeRecord) {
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

  return (
    <Card
      extra={
        <Tag
          className="status-tag"
          color={mobileStatusColor(lease.status)}
          fill="outline"
        >
          {leaseStatusLabels[lease.status] ?? lease.status}
        </Tag>
      }
      className="card-frame"
      headerClassName="section-heading"
      title={<h2>合同信息</h2>}
    >
      {canManage && lease.canEdit && (
        <Button size="small" fill="outline" onClick={() => setEditing('edit')}>
          编辑租约
        </Button>
      )}
      {canAmend && (
        <section className="grid gap-2 my-3">
          <h3>合同变更</h3>
          <div className="flex flex-wrap gap-2">
            {!pendingFees && !!lease.billingDates?.length && (
              <Button
                size="small"
                fill="outline"
                onClick={() => setEditing('amend')}
              >
                租金及费用调整
              </Button>
            )}
            <Button
              size="small"
              fill="outline"
              onClick={() => setEditing('term')}
            >
              租期调整
            </Button>
            {hasPermission(user, 'bill:adjust') && (
              <Button
                size="small"
                fill="outline"
                onClick={() => setEditing('deposit')}
              >
                押金调整
              </Button>
            )}
          </div>
          {pendingFees && (
            <p className="meta-text">已有待生效调整，详情见合同变更记录。</p>
          )}
        </section>
      )}
      {(task === 'amend' || (task && typeof task === 'object')) && (
        <LeaseRentChange
          key={typeof task === 'object' ? task.id : task}
          lease={lease}
          pending={typeof task === 'object' ? task : undefined}
          transition={transition}
          onClose={() => setEditing(null)}
        />
      )}
      {task && typeof task === 'string' && task !== 'amend' && (
        <LeaseTermsForm
          key={task}
          mode={task}
          lease={lease}
          transition={transition}
          onClose={() => setEditing(null)}
        />
      )}
      <DescriptionList
        items={[
          ...(lease.transferSuccessorId
            ? [
                {
                  label: '已换房',
                  value: (
                    <Button
                      size="small"
                      fill="none"
                      onClick={() =>
                        navigate('/leases/' + lease.transferSuccessorId)
                      }
                    >
                      查看新租约
                    </Button>
                  ),
                },
              ]
            : []),
          ...(lease.transferFromLeaseId
            ? [
                {
                  label: '换房来源',
                  value: (
                    <Button
                      size="small"
                      fill="none"
                      onClick={() =>
                        navigate('/leases/' + lease.transferFromLeaseId)
                      }
                    >
                      查看原租约
                    </Button>
                  ),
                },
              ]
            : []),
          { label: '租约编号', value: lease.ref },
          {
            label: '房间',
            value: `${lease.room?.apartment?.name ?? ''} ${lease.room?.roomNo ?? ''}`,
          },
          {
            label: '租期',
            value: `${formatDate(lease.startDate)} 至 ${lease.endDate ? formatDate(lease.endDate) : '不定期'}`,
          },
          ...(signedEndDate && signedEndDate !== lease.endDate
            ? [{ label: '原始签约到期日', value: formatDate(signedEndDate) }]
            : []),
          ...(lease.originalEndDate &&
          lease.originalEndDate !== signedEndDate &&
          lease.originalEndDate !== lease.endDate
            ? [
                {
                  label: '续租前到期日',
                  value: formatDate(lease.originalEndDate),
                },
              ]
            : []),
          {
            label: '付款周期',
            value: rentCycleLabels[lease.rentCycle] ?? lease.rentCycle,
          },
          { label: '付款日', value: `每月 ${lease.paymentDay} 日` },
          { label: '约定房租押金', value: formatMoney(lease.depositAmount) },
          ...(lease.endDate
            ? [
                {
                  label: '到期自动续住',
                  value: lease.autoRenew ? '已约定' : '未约定',
                },
              ]
            : []),
          ...(lease.renewedFromLeaseId
            ? [
                {
                  label: '续住来源',
                  value: (
                    <Button
                      size="small"
                      fill="none"
                      onClick={() =>
                        navigate(`/leases/${lease.renewedFromLeaseId}`)
                      }
                    >
                      查看原租约
                    </Button>
                  ),
                },
              ]
            : []),
          ...(lease.managementHandoverId
            ? [
                {
                  label: '解约原因',
                  value: hasPermission(user, 'master_lease:view') ? (
                    <Button
                      size="small"
                      fill="none"
                      onClick={() =>
                        navigate(`/master-leases/${lease.managementHandoverId}`)
                      }
                    >
                      查看交割档案
                    </Button>
                  ) : (
                    '公寓交割'
                  ),
                },
              ]
            : []),
          ...(lease.autoRenewedAt
            ? [
                {
                  label: '最近自动续租日',
                  value: formatDate(lease.autoRenewedAt),
                },
              ]
            : []),
          ...(lease.reservedUntil
            ? [{ label: '预留截止日', value: formatDate(lease.reservedUntil) }]
            : []),
          ...(lease.checkoutPlan
            ? [
                {
                  label: '约定退租日',
                  value: formatDate(lease.checkoutPlan.terminateDate),
                },
              ]
            : []),
          ...(lease.terminatedAt
            ? [{ label: '占用结束时间', value: formatDate(lease.terminatedAt) }]
            : []),
          ...(lease.importHandover
            ? [
                { label: '来源台账', value: lease.importHandover.sourceName },
                {
                  label: '台账截止日',
                  value: formatDate(lease.importHandover.cutoffDate),
                },
              ]
            : []),
          { label: '录入时间', value: formatDateTime(lease.createdAt) },
          { label: '更新时间', value: formatDateTime(lease.updatedAt) },
          { label: '备注', value: lease.note || '—' },
        ]}
      />
      <section aria-label="合同约定费用">
        <h3 className="mbs-4 mbe-1 pbs-3 [border-block-start:1px_solid_var(--line)] text-ui-secondary">
          合同约定费用
        </h3>
        <DescriptionList layout="rows" items={leaseContractFeeItems(lease)} />
      </section>
      {(lease.amendments.length > 0 || Boolean(lease.rentChanges?.length)) && (
        <div>
          <h3 className="mbs-4 mbe-1 pbs-3 [border-block-start:1px_solid_var(--line)] text-ui-secondary">
            合同变更记录
          </h3>
          <div className="flex flex-col gap-0">
            {lease.rentChanges?.map((change) => (
              <div
                className="record-row"
                key={change.id + String(cancel.isPending)}
              >
                <SwipeAction
                  className="select-none"
                  aria-label={`${formatDate(change.effectiveDate)} 起的合同变更 · ${change.reason}`}
                  rightActions={
                    !cancel.isPending &&
                    canAmend &&
                    lease.editableRentChangeIds?.includes(change.id)
                      ? [
                          {
                            key: 'edit',
                            color: 'primary',
                            text: '修改调整',
                            onClick: () => setEditing(change),
                          },
                          {
                            key: 'cancel',
                            text: '撤销变更',
                            color: 'danger',
                            onClick: () => void handleCancel(change),
                          },
                        ]
                      : []
                  }
                >
                  <div className="record-title">
                    {change.depositAmount !== undefined
                      ? '押金调整'
                      : change.endDate !== undefined
                        ? '租期调整'
                        : '租金及费用调整'}{' '}
                    · {formatDate(change.effectiveDate)} 起
                    {change.cancelledAt
                      ? ' · 已撤销'
                      : change.effectiveDate > businessToday()
                        ? ' · 待生效'
                        : ''}
                    {!change.cancelledAt && change.correctedAt && ' · 已更正'}
                  </div>
                  <p className="meta-text">
                    {change.reason}
                    {change.recordedAt &&
                      ' · 登记于 ' + formatDateTime(change.recordedAt)}
                    {change.autoRenew !== undefined &&
                      (change.autoRenew ? ' · 到期自动续住' : ' · 不自动续住')}
                    {change.previousEndDate !== undefined &&
                      ' · 原到期日 ' +
                        (change.previousEndDate
                          ? formatDate(change.previousEndDate)
                          : '不定期')}
                    {change.rentAmount !== undefined &&
                      change.previousRentAmount !== undefined &&
                      ' · 原租金 ' + formatMoney(change.previousRentAmount)}
                    {change.previousDepositAmount !== undefined &&
                      ' · 原押金 ' + formatMoney(change.previousDepositAmount)}
                    {change.rentAmount !== undefined &&
                      ` · 每期租金 ${formatMoney(change.rentAmount)}`}
                    {change.depositAmount !== undefined &&
                      ` · 押金 ${formatMoney(change.depositAmount)}`}
                    {change.rentCycle &&
                      ` · ${rentCycleLabels[change.rentCycle]}`}
                    {change.endDate !== undefined &&
                      ` · ${change.endDate ? '到期日 ' + formatDate(change.endDate) : '不定期'}`}
                    {change.paymentDay !== undefined &&
                      ` · 付款日 ${change.paymentDay} 日`}
                    {change.waterUnitPrice !== undefined &&
                      ` · 水费 ${formatMoney(change.waterUnitPrice)}/吨`}
                    {change.powerUnitPrice !== undefined &&
                      ` · 电费 ${formatMoney(change.powerUnitPrice)}/度`}
                    {change.fees !== undefined && ' · 附加费已变更'}
                  </p>
                </SwipeAction>
              </div>
            ))}
            {lease.amendments.map((item) => (
              <div className="record-row" key={item.id}>
                <SwipeAction
                  className="select-none"
                  aria-label={`录入更正 ${formatDateTime(item.createdAt)} 的操作`}
                  rightActions={
                    item.correction?.statementId &&
                    hasPermission(user, 'bill:view')
                      ? [
                          {
                            key: 'bill',
                            color: 'primary',
                            text: '查看差额账单',
                            onClick: () =>
                              void navigate(
                                `/bills/${item.correction?.statementId}`,
                              ),
                          },
                        ]
                      : []
                  }
                >
                  <div className="record-title">
                    {item.correction ? '录入更正' : '原合同续约'} ·{' '}
                    {formatDateTime(item.createdAt)}
                  </div>
                  <p className="meta-text mt-1">
                    {item.correction?.reason ??
                      '合同条款已变更，历史版本已保留。'}
                  </p>
                  {item.correction && (
                    <DescriptionList
                      items={correctionChanges(item.before, item.after).map(
                        (change) => ({
                          label: change.label,
                          value: `${change.before} → ${change.after}`,
                        }),
                      )}
                    />
                  )}
                </SwipeAction>
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
