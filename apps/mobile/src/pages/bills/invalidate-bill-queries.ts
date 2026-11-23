import type { QueryClient } from '@tanstack/react-query';
import {
  getBillsControllerListQueryKey,
  getBillsControllerBillingPeriodsQueryKey,
  getBillsControllerLeaseGroupsQueryKey,
  getBillsControllerStatusCountsQueryKey,
  getBillsControllerOverdueSummaryQueryKey,
  getBillsControllerPendingSummaryQueryKey,
} from '@rental-hub/api-client';

/** 账单变更后刷新列表及应收汇总。 */
export async function invalidateBillQueries(client: QueryClient) {
  await Promise.all([
    client.invalidateQueries({
      queryKey: getBillsControllerBillingPeriodsQueryKey(),
    }),
    client.invalidateQueries({
      queryKey: getBillsControllerLeaseGroupsQueryKey(),
    }),
    client.invalidateQueries({
      queryKey: getBillsControllerStatusCountsQueryKey(),
    }),
    client.invalidateQueries({ queryKey: getBillsControllerListQueryKey() }),
    client.invalidateQueries({
      queryKey: getBillsControllerPendingSummaryQueryKey(),
    }),
    client.invalidateQueries({
      queryKey: getBillsControllerOverdueSummaryQueryKey(),
    }),
  ]);
}
