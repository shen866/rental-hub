import { Button } from 'antd-mobile';
import { useNavigate } from 'react-router-dom';
import { useDepositsControllerList } from '@rental-hub/api-client';
import { ListState, Status } from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';
import { date, statusText } from '../../lib/format';
import CheckoutCard from './CheckoutCard';
import ModuleLayout from './ModuleLayout';

/** 同时展示租客退租与房东退房，押金余额取自当前押金台账。 */
export default function CheckoutsPage() {
  const navigate = useNavigate();
  const { checkouts, loading, checkoutsError, retry } = useRentalData();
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
  const pendingCount = checkouts.filter(
    (item) => item.status === 'INSPECTED',
  ).length;
  return (
    <ModuleLayout
      title="退租验收"
      eyebrow="CHECKOUT"
      heading={`${pendingCount} 项退租待处理`}
      description="验收、定损、终表、租金结算和押金退付由后端统一结算。"
    >
      <section className="checkout-list">
        <ListState
          loading={loading || depositsQuery.isLoading}
          error={checkoutsError ?? depositsQuery.error}
          onRetry={() => void retry()}
          empty={!checkouts.length}
        />
        {checkouts.map((checkout) => (
          <div key={checkout.id}>
            {checkout.lease ? (
              <CheckoutCard
                checkout={checkout}
                depositBalance={balances.get(checkout.leaseId)}
              />
            ) : (
              <div className="checkout-card">
                <div className="checkout-top">
                  <h2>
                    {checkout.masterLease?.apartment?.name} ·{' '}
                    {checkout.masterLease?.landlord?.name}
                  </h2>
                  <Status>{statusText(checkout.status)}</Status>
                </div>
                <p>房东退房 · {date(checkout.terminateDate)}</p>
              </div>
            )}
            <Button
              block
              fill="none"
              onClick={() => void navigate(`/checkouts/${checkout.id}`)}
            >
              查看结算详情
            </Button>
          </div>
        ))}
      </section>
    </ModuleLayout>
  );
}
