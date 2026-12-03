import type { QueryClient } from '@tanstack/react-query';
import {
  getBillsControllerStatementQueryKey,
  getBillsControllerStatementsQueryKey,
  getBillsControllerFailuresQueryKey,
  getBillsControllerGetByIdQueryKey,
  getBillsControllerGetUtilityReadingContextQueryKey,
  getBillsControllerHistoryQueryKey,
  getBillsControllerLeaseGroupsQueryKey,
  getBillsControllerListQueryKey,
  getBillsControllerOverdueSummaryQueryKey,
  getBillsControllerPendingByLeaseQueryKey,
  getBillsControllerPendingSummaryQueryKey,
  getBillsControllerStatusCountsQueryKey,
} from './generated/bills/bills';
import {
  getCheckoutsControllerGetByIdQueryKey,
  getCheckoutsControllerListQueryKey,
} from './generated/checkouts/checkouts';
import { getDepositsControllerListQueryKey } from './generated/deposits/deposits';
import {
  getLedgerControllerApartmentPeriodQueryKey,
  getLedgerControllerOverviewQueryKey,
  getLedgerControllerRoomPeriodQueryKey,
} from './generated/ledger/ledger';
import { getLeaseChargesControllerSummaryQueryKey } from './generated/lease-charges/lease-charges';
import {
  getLeasesControllerPrepareCheckoutBillsUrl,
  getLeasesControllerGetByIdQueryKey,
} from './generated/leases/leases';
import {
  getMeterReadingsControllerListQueryKey,
  getMeterReadingsControllerListTasksQueryKey,
} from './generated/meter-readings/meter-readings';
import {
  getPaymentsControllerListQueryKey,
  getPaymentsControllerSummaryQueryKey,
} from './generated/payments/payments';

const bills = [
  getBillsControllerStatementsQueryKey(),
  getBillsControllerFailuresQueryKey(),
  getBillsControllerLeaseGroupsQueryKey(),
  getBillsControllerListQueryKey(),
  getBillsControllerOverdueSummaryQueryKey(),
  getBillsControllerPendingByLeaseQueryKey(),
  getBillsControllerPendingSummaryQueryKey(),
  getBillsControllerStatusCountsQueryKey(),
  getLedgerControllerOverviewQueryKey(),
  getCheckoutsControllerListQueryKey(),
];

const payments = [
  getDepositsControllerListQueryKey(),
  getPaymentsControllerListQueryKey(),
  getPaymentsControllerSummaryQueryKey(),
];

const readings = [
  getMeterReadingsControllerListQueryKey(),
  getMeterReadingsControllerListTasksQueryKey(),
];

const idPlaceholder = '{id}';
const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const billDetailPaths = [
  getLeasesControllerPrepareCheckoutBillsUrl(idPlaceholder),
  getBillsControllerStatementQueryKey(idPlaceholder)[0],
  getBillsControllerGetByIdQueryKey(idPlaceholder)[0],
  getBillsControllerHistoryQueryKey(idPlaceholder)[0],
  getBillsControllerGetUtilityReadingContextQueryKey(idPlaceholder)[0],
  getCheckoutsControllerGetByIdQueryKey(idPlaceholder)[0],
  getLedgerControllerApartmentPeriodQueryKey(idPlaceholder)[0],
  getLedgerControllerRoomPeriodQueryKey(idPlaceholder)[0],
];

const paymentDetailPaths = [
  getLeasesControllerGetByIdQueryKey(idPlaceholder)[0],
  getLeaseChargesControllerSummaryQueryKey(idPlaceholder)[0],
];

/** 生成键把 ID 嵌在路径中，按模板匹配同类详情，覆盖合并收款和原流水退款涉及的多张账单。 */
function matchesDetailPath(path: string, template: string) {
  const [prefix, suffix] = template.split(idPlaceholder);
  return (
    path.startsWith(prefix) &&
    path.endsWith(suffix) &&
    uuidPattern.test(path.slice(prefix.length, path.length - suffix.length))
  );
}

/** 刷新账单及受本次操作影响的账务查询，覆盖带筛选条件和分页的缓存。 */
export async function invalidateBillQueries(
  client: QueryClient,
  change: 'bill' | 'payment' | 'meter-reading' = 'bill',
) {
  const detailPaths =
    change === 'payment'
      ? [...billDetailPaths, ...paymentDetailPaths]
      : billDetailPaths;
  const affectedQueries =
    change === 'payment'
      ? payments
      : change === 'meter-reading'
        ? readings
        : [];
  await Promise.all([
    ...[...bills, ...affectedQueries].map((queryKey) =>
      client.invalidateQueries({ queryKey }),
    ),
    client.invalidateQueries({
      predicate: ({ queryKey: [path] }) =>
        typeof path === 'string' &&
        detailPaths.some((template) => matchesDetailPath(path, template)),
    }),
  ]);
}
