import { Toast } from 'antd-mobile';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  leaseChargesControllerStop,
  useLeaseChargesControllerSummary,
  type LeaseCharge,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import { getErrorMessage, today } from '../../lib/format';
import LeaseChargeForm from './LeaseChargeForm';
import LeaseChargeListItem from './LeaseChargeListItem';
import layoutStyles from '../../styles/layout.module.css';
import recordStyles from '../../styles/record.module.css';

/** 展示已关联的周期服务并提供调价、停用操作。 */
export default function LeaseChargesSection({
  leaseId,
  startDate,
  canManageBills,
  active,
  canAdjustBills,
}: {
  leaseId: string;
  startDate: string;
  canManageBills: boolean;
  active: boolean;
  canAdjustBills: boolean;
}) {
  const summary = useLeaseChargesControllerSummary(leaseId);
  const client = useQueryClient();
  const [editingCharge, setEditingCharge] = useState<LeaseCharge>();
  const stop = useMutation({
    mutationFn: (id: string) =>
      leaseChargesControllerStop(leaseId, id, { stopDate: today() }),
    onSuccess: async () => {
      Toast.show('已停用，已收费用不退');
      await client.invalidateQueries();
    },
    onError: (error) => {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
    },
  });
  if (summary.isSuccess && !summary.data.data.charges.length) return null;

  return (
    <section>
      <div className={layoutStyles.detailListHeading}>
        <h2>关联费用</h2>
      </div>
      <AsyncContent
        loading={summary.isLoading}
        error={summary.error}
        onRetry={() => void summary.refetch()}
      >
        <div className={recordStyles.recordList}>
          {summary.data?.data.charges.map((charge) => (
            <LeaseChargeListItem
              key={charge.id}
              charge={charge}
              canAdjust={active && canAdjustBills && !charge.stopDate}
              canManage={active && canManageBills && !charge.stopDate}
              stopping={stop.isPending}
              onEdit={() => setEditingCharge(charge)}
              onStop={() => stop.mutate(charge.id)}
            />
          ))}
        </div>
      </AsyncContent>
      {editingCharge && (
        <LeaseChargeForm
          leaseId={leaseId}
          startDate={startDate}
          recurring
          charge={editingCharge}
          onClose={() => setEditingCharge(undefined)}
        />
      )}
    </section>
  );
}
