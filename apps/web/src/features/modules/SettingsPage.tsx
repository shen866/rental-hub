import {
  useDepositsControllerList,
  useFeeTypesControllerList,
} from '@rental-hub/api-client';
import { ListState, SectionTitle, Status } from '../../components/UI';
import { date, money, statusText } from '../../lib/format';
import ModuleLayout from './ModuleLayout';

export default function SettingsPage() {
  const deposits = useDepositsControllerList({ pageSize: 100 });
  const feeTypes = useFeeTypesControllerList();
  const depositItems = deposits.data?.data.items ?? [];
  const fees = feeTypes.data?.data ?? [];
  return (
    <ModuleLayout title="费用与押金" eyebrow="DEPOSIT & FEES">
      <SectionTitle title="押金台账" />
      <section className="deposit-list">
        <ListState
          loading={deposits.isLoading}
          error={deposits.error}
          onRetry={() => void deposits.refetch()}
          empty={!depositItems.length}
        />
        {depositItems.map((deposit) => (
          <div className="ledger-row" key={deposit.id}>
            <div>
              <i className="income-dot" />
              <span>
                {deposit.lease.tenant.name} · {deposit.lease.room.roomNo}
                <small>
                  {statusText(deposit.status)} · {date(deposit.createdAt)}
                </small>
              </span>
            </div>
            <b>
              {money(
                deposit.paidAmount -
                  deposit.deductedAmount -
                  deposit.refundedAmount,
              )}
            </b>
          </div>
        ))}
      </section>
      <SectionTitle title="附加费类型" />
      <ListState
        loading={feeTypes.isLoading}
        error={feeTypes.error}
        onRetry={() => void feeTypes.refetch()}
        empty={!fees.length}
      />
      <div className="fee-types">
        {fees.map((fee) => (
          <span key={fee.id}>
            {fee.name}
            <Status>启用</Status>
          </span>
        ))}
      </div>
    </ModuleLayout>
  );
}
