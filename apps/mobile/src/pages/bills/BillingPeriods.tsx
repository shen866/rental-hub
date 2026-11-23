import {
  billsControllerBillingPeriods,
  getBillsControllerBillingPeriodsQueryKey,
} from '@rental-hub/api-client';
import BillingPeriodRow from './BillingPeriodRow';
import AsyncContent from '../../components/AsyncContent';
import CardListLoader from '../../components/CardListLoader';
import useCardList from '../../hooks/useCardList';

/** 账期按租约和交租月份滚动加载，账单详情仍直接打开账单。 */
export default function BillingPeriods({
  keyword,
  leaseId,
  onSelect,
}: {
  keyword?: string;
  leaseId?: string;
  onSelect: (id: string) => void;
}) {
  const query = useCardList(
    billsControllerBillingPeriods,
    getBillsControllerBillingPeriodsQueryKey,
    { keyword, leaseId, pageSize: 20 },
  );
  const billingPeriods = query.data?.data.items ?? [];
  return (
    <>
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty={!billingPeriods.length}
        onRetry={() => void query.refetch()}
      >
        <div>
          {billingPeriods.map((billingPeriod) => (
            <BillingPeriodRow
              key={`${billingPeriod.leaseId}-${billingPeriod.billingMonth}`}
              billingPeriod={billingPeriod}
              onSelect={onSelect}
            />
          ))}
        </div>
      </AsyncContent>
      <CardListLoader query={query} />
    </>
  );
}
