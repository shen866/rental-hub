import { Button, Toast } from 'antd-mobile';
import {
  useBillsControllerFailures,
  useBillsControllerRetryFailure,
} from '@rental-hub/api-client';
import { useRentalData } from '../../data/RentalDataContext';
import { date, errorMessage } from '../../lib/format';
import { PERMISSIONS, usePermission } from '../../auth/permissions';

export default function BillingFailures({ leaseId }: { leaseId?: string }) {
  const { refresh } = useRentalData();
  const failures = useBillsControllerFailures();
  const retry = useBillsControllerRetryFailure({
    mutation: {
      async onSuccess() {
        Toast.show('重试完成');
        await Promise.all([failures.refetch(), refresh()]);
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const items = (failures.data?.data ?? []).filter(
    (item) => !leaseId || item.targetId === leaseId,
  );

  const can = usePermission();
  if (failures.isLoading || items.length === 0) return null;

  return (
    <section className="billing-failures" aria-label="出账失败记录">
      <div className="list-caption">
        {items.length} 条出账失败<span>可单独重试</span>
      </div>
      {items.map((item) => (
        <div className="ledger-row" key={item.id}>
          <div>
            <span>
              租约 {item.targetId.slice(0, 8)} · 截至 {date(item.throughDate)}
              <small>{item.error ?? '出账失败，请重试'}</small>
            </span>
          </div>
          {can(PERMISSIONS.billManage) && (
            <Button
              size="small"
              color="primary"
              loading={retry.isPending && retry.variables?.id === item.id}
              disabled={retry.isPending}
              onClick={() => retry.mutate({ id: item.id })}
            >
              重试
            </Button>
          )}
        </div>
      ))}
    </section>
  );
}
