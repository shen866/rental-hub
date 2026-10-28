import { ListState } from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';
import CheckoutCard from './CheckoutCard';
import ModuleLayout from './ModuleLayout';

export default function CheckoutsPage() {
  const { checkouts, loading, checkoutsError, retry } = useRentalData();
  const tenantCheckouts = checkouts.filter((item) => item.lease);
  const pendingCount = checkouts.filter(
    (item) => item.status === 'INSPECTED',
  ).length;

  return (
    <ModuleLayout
      title="退租验收"
      eyebrow="CHECKOUT"
      heading={`${pendingCount} 项退租待处理`}
      description="验收、定损、终表、租金结算和押金退付在同一流程完成。"
    >
      <section className="checkout-list">
        <ListState
          loading={loading}
          error={checkoutsError}
          onRetry={() => void retry()}
          empty={!tenantCheckouts.length}
        />
        {tenantCheckouts.map((checkout) => (
          <CheckoutCard checkout={checkout} key={checkout.id} />
        ))}
      </section>
    </ModuleLayout>
  );
}
