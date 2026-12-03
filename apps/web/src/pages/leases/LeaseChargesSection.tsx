import { Button, Card, Space } from 'antd-mobile';
import { useState } from 'react';
import {
  useLeaseChargesControllerSummary,
  type LeaseCharge,
  type LeaseDetailResponseDto,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import { today } from '../../lib/format';
import LeaseContractFeeRows from './LeaseContractFeeRows';
import LeaseChargeForm from './LeaseChargeForm';
import LeaseChargeListItem from './LeaseChargeListItem';
import LeaseChargeStopForm from './LeaseChargeStopForm';
import cardStyles from '../../styles/card.module.css';
import recordStyles from '../../styles/record.module.css';

/** 逐项列出租约费用，合同外月费按账单权限加载并提供维护入口。 */
export default function LeaseChargesSection({
  lease,
  canViewBills,
  onViewBills,
  canManageBills,
  active,
  canAdjustBills,
}: {
  lease: LeaseDetailResponseDto;
  canViewBills: boolean;
  onViewBills: () => void;
  canManageBills: boolean;
  active: boolean;
  canAdjustBills: boolean;
}) {
  const [editing, setEditing] = useState<LeaseCharge | 'new'>();
  const [stopping, setStopping] = useState<LeaseCharge>();
  const summary = useLeaseChargesControllerSummary(lease.id, {
    query: { enabled: canViewBills },
  });
  const charges = summary.data?.data.charges ?? [];
  const endDate =
    lease.status === 'PENDING_CHECKOUT'
      ? undefined
      : lease.endDate?.slice(0, 10);
  return (
    <Card
      className={cardStyles.card}
      headerClassName={cardStyles.sectionHeading}
      title={<h2>租约费用</h2>}
      extra={
        canViewBills && (
          <Space wrap>
            <Button
              size="small"
              fill="none"
              color="primary"
              onClick={onViewBills}
            >
              查看账单流水
            </Button>
            {active && canManageBills && (
              <Button
                size="small"
                color="primary"
                fill="outline"
                onClick={() => setEditing('new')}
              >
                开通月费
              </Button>
            )}
          </Space>
        )
      }
    >
      <div className={recordStyles.recordList}>
        <LeaseContractFeeRows lease={lease} />
        {canViewBills && (
          <AsyncContent
            loading={summary.isLoading}
            error={summary.error}
            onRetry={() => void summary.refetch()}
          >
            {charges.map((charge) => (
              <LeaseChargeListItem
                key={charge.id}
                charge={charge}
                canAdjust={
                  active &&
                  canAdjustBills &&
                  (!charge.stopDate || charge.stopDate > today())
                }
                canManage={
                  active &&
                  canManageBills &&
                  (!charge.stopDate || charge.stopDate > today())
                }
                onEdit={() => setEditing(charge)}
                onStop={() => setStopping(charge)}
              />
            ))}
          </AsyncContent>
        )}
      </div>
      {editing && (
        <LeaseChargeForm
          leaseId={lease.id}
          startDate={lease.startDate}
          endDate={endDate}
          recurring
          charge={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(undefined)}
        />
      )}
      {stopping && (
        <LeaseChargeStopForm
          leaseId={lease.id}
          charge={stopping}
          endDate={endDate}
          onClose={() => setStopping(undefined)}
        />
      )}
    </Card>
  );
}
