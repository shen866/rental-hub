import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useDepositsControllerList,
  type Checkout,
} from '@rental-hub/api-client';
import { PERMISSIONS, usePermission } from '../../auth/permissions';
import { ListState } from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';
import CheckoutCard from './CheckoutCard';
import CheckoutSettleForm from './CheckoutSettleForm';
import ModuleLayout from './ModuleLayout';

const statusPriority = {
  INSPECTED: 0,
  SETTLED: 1,
  VOID: 2,
} as const;

/** 同时展示租客退租与房东退房，优先处理待结算验收单。 */
export default function CheckoutsPage() {
  const navigate = useNavigate();
  const can = usePermission();
  const { checkouts, loading, checkoutsError, refresh, retry } =
    useRentalData();
  const [settleTarget, setSettleTarget] = useState<Checkout | null>(null);
  const [settleOpen, setSettleOpen] = useState(false);
  const depositsQuery = useDepositsControllerList({ pageSize: 1000 });
  const balances = new Map<string, number>();
  (depositsQuery.data?.data.items ?? []).forEach((deposit) => {
    balances.set(
      deposit.leaseId,
      (balances.get(deposit.leaseId) ?? 0) +
        deposit.paidAmount -
        deposit.deductedAmount -
        deposit.refundedAmount,
    );
  });
  const sortedCheckouts = [...checkouts].sort(
    (left, right) => statusPriority[left.status] - statusPriority[right.status],
  );
  const pendingCount = checkouts.filter(
    (checkout) => checkout.status === 'INSPECTED',
  ).length;

  return (
    <ModuleLayout>
      <section className="checkout-list">
        {pendingCount > 0 && (
          <div className="checkout-summary">
            <span>{pendingCount} 项待结算</span>
            <strong>待处理已置顶</strong>
          </div>
        )}
        <ListState
          loading={loading || depositsQuery.isLoading}
          error={checkoutsError ?? depositsQuery.error}
          onRetry={() => void retry()}
          empty={!checkouts.length}
          emptyText="暂无退租验收单"
        />
        {sortedCheckouts.map((checkout) => (
          <CheckoutCard
            key={checkout.id}
            checkout={checkout}
            depositBalance={balances.get(checkout.leaseId)}
            onClick={() => void navigate(`/checkouts/${checkout.id}`)}
            onSettle={
              can(PERMISSIONS.leaseManage) &&
              checkout.lease &&
              checkout.status === 'INSPECTED'
                ? () => {
                    setSettleTarget(checkout);
                    setSettleOpen(true);
                  }
                : undefined
            }
          />
        ))}
      </section>
      <CheckoutSettleForm
        key={settleTarget?.id ?? 'none'}
        checkout={settleTarget ?? undefined}
        checkoutId={settleTarget?.id ?? ''}
        open={settleOpen}
        onClose={() => setSettleOpen(false)}
        onSaved={() => void refresh()}
      />
    </ModuleLayout>
  );
}
