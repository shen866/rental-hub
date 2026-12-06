import usePopupTarget from '../../../../hooks/usePopupTarget';
import { useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { useAuth } from '../../../../auth/AuthContext';
import { hasPermission } from '../../../../lib/permissions';
import LeaseCorrectionPopup from './LeaseCorrectionPopup';
import { correctionChanges } from './lease-correction-fields';
import { Button, Card, Tag } from 'antd-mobile';
import type { LeaseDetailResponseDto } from '@rental-hub/api-client';
import { mobileStatusColor } from '../../../../lib/status-color';
import DescriptionList from '../../../../components/DescriptionList/DescriptionList';
import { leaseStatusLabels, rentCycleLabels } from '../../../../lib/labels';
import {
  formatDate,
  formatDateTime,
  formatMoney,
} from '../../../../lib/format';
import LeaseContractFeeRows from '../LeaseContractFeeRows';

/** 展示租期、付款约定、合同费用与变更记录。 */
export default function LeaseContractInfoSection({
  lease,
}: {
  lease: LeaseDetailResponseDto;
}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [editing, setEditing] = useState(false);
  const [showCorrection, transition] = usePopupTarget(editing);
  const canCorrect =
    hasPermission(user, 'lease:manage') && lease.status === 'ACTIVE';
  const signedEndDate =
    lease.signedEndDate ?? lease.originalEndDate ?? lease.endDate;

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
      {canCorrect && (
        <Button size="small" fill="outline" onClick={() => setEditing(true)}>
          更正录入
        </Button>
      )}
      {showCorrection && (
        <LeaseCorrectionPopup
          transition={transition}
          id={lease.id}
          onClose={() => setEditing(false)}
        />
      )}
      <DescriptionList
        items={[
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
        <div className="flex flex-col gap-0">
          <LeaseContractFeeRows
            lease={lease}
            rowClassName="py-1 text-ui-secondary [overflow-wrap:anywhere]"
          />
        </div>
      </section>
      {lease.amendments.length > 0 && (
        <div>
          <h3 className="mbs-4 mbe-1 pbs-3 [border-block-start:1px_solid_var(--line)] text-ui-secondary">
            合同变更记录
          </h3>
          <div className="flex flex-col gap-0">
            {lease.amendments.map((item) => (
              <div className="record-row" key={item.id}>
                <div className="record-title">
                  {item.correction ? '录入更正' : '原合同续约'} ·{' '}
                  {formatDateTime(item.createdAt)}
                </div>
                <p className="meta-text mt-1">
                  {item.correction?.reason ??
                    '合同条款已变更，历史版本已保留。'}
                </p>
                {item.correction?.statementId &&
                  hasPermission(user, 'bill:view') && (
                    <Button
                      size="small"
                      fill="none"
                      color="primary"
                      onClick={() =>
                        void navigate(`/bills/${item.correction?.statementId}`)
                      }
                    >
                      查看差额账单
                    </Button>
                  )}
                {item.correction && (
                  <DescriptionList
                    items={correctionChanges(item.before, item.after)}
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
