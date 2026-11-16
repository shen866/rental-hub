import {
  disbursementsControllerList,
  getDisbursementsControllerListQueryKey,
  getPaymentsControllerListQueryKey,
  paymentsControllerList,
  type Disbursement,
  type Payment,
} from '@rental-hub/api-client';
import useCardList from '../../hooks/useCardList';
import type { FlowFilters } from './FlowFilterPanel';

export type FlowKind = 'payments' | 'disbursements';

/** 按时间合并两类流水，只展示顺序已经确定的记录。 */
export default function useFlowList(
  filters: FlowFilters,
  kind: FlowKind | undefined,
  canViewPayments: boolean,
  canViewDisbursements: boolean,
) {
  const showPayments = canViewPayments && kind !== 'disbursements';
  const showDisbursements = canViewDisbursements && kind !== 'payments';
  const { apartment, ...conditions } = filters;
  const params = { ...conditions, apartmentId: apartment?.value, pageSize: 20 };
  const payments = useCardList(
    paymentsControllerList,
    getPaymentsControllerListQueryKey,
    params,
    { query: { enabled: showPayments } },
  );
  const disbursements = useCardList(
    disbursementsControllerList,
    getDisbursementsControllerListQueryKey,
    params,
    { query: { enabled: showDisbursements } },
  );
  const queries = [
    ...(showPayments ? [payments] : []),
    ...(showDisbursements ? [disbursements] : []),
  ];
  const items = queries
    .flatMap<Payment | Disbursement>((query) => query.data?.data.items ?? [])
    .sort((a, b) => Date.parse(b.paidAt) - Date.parse(a.paidAt));
  // 先补齐最早遇到的分页边界，避免另一类流水提前出现在列表末尾。
  const edges = new Map(
    queries
      .filter((query) => query.hasNextPage)
      .map((query) => [query.data?.data.items.at(-1), query]),
  );
  const edgeIndex = items.findIndex((item) => edges.has(item));
  const visible = edgeIndex < 0 ? items : items.slice(0, edgeIndex + 1);
  const next = edges.get(items[edgeIndex]);

  return {
    items: visible,
    total: queries.reduce(
      (total, query) => total + (query.data?.data.total ?? 0),
      0,
    ),
    loading: queries.some((query) => query.isLoading),
    error: queries.find((query) => query.error && !query.isFetchNextPageError)
      ?.error,
    refetch: () => Promise.all(queries.map((query) => query.refetch())),
    loader: {
      data: { data: { items: visible } },
      hasNextPage: Boolean(next),
      listKey: JSON.stringify(queries.map((query) => query.listKey)),
      fetchNextPage: async () =>
        next?.fetchNextPage() ?? { isError: false, error: null },
    },
  };
}
