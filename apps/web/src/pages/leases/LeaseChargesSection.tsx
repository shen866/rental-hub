import { Button } from 'antd-mobile';
import { useState } from 'react';
import {
  useLeaseChargesControllerSummary,
  type LeaseCharge,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import { today } from '../../lib/format';
import LeaseChargeForm from './LeaseChargeForm';
import LeaseChargeListItem from './LeaseChargeListItem';
import LeaseChargeStopForm from './LeaseChargeStopForm';
import layoutStyles from '../../styles/layout.module.css';
import recordStyles from '../../styles/record.module.css';

/** 在合同外费用分区开通、调价、停用服务，并保留历次开通期间。 */
export default function LeaseChargesSection({
  leaseId,
  startDate,
  endDate,
  canManageBills,
  active,
  canAdjustBills,
}: {
  leaseId: string;
  startDate: string;
  endDate?: string;
  canManageBills: boolean;
  active: boolean;
  canAdjustBills: boolean;
}) {
  const [editing, setEditing] = useState<LeaseCharge | 'new'>();
  const [stopping, setStopping] = useState<LeaseCharge>();
  const summary = useLeaseChargesControllerSummary(leaseId);
  const charges = summary.data?.data.charges ?? [];
  return (
    <section>
      <div className={layoutStyles.detailListHeading}>
        <h2>合同外费用</h2>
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
      </div>
      <AsyncContent
        loading={summary.isLoading}
        error={summary.error}
        empty={!charges.length}
        emptyDescription="暂无合同外月费"
        onRetry={() => void summary.refetch()}
      >
        <div className={recordStyles.recordList}>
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
        </div>
      </AsyncContent>
      {editing && (
        <LeaseChargeForm
          leaseId={leaseId}
          startDate={startDate}
          endDate={endDate}
          recurring
          charge={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(undefined)}
        />
      )}
      {stopping && (
        <LeaseChargeStopForm
          leaseId={leaseId}
          charge={stopping}
          endDate={endDate}
          onClose={() => setStopping(undefined)}
        />
      )}
    </section>
  );
}
