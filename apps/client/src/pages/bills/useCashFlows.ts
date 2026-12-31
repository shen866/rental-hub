import { ledgerControllerFlows } from '@rental-hub/api-client';
import { businessDay } from '../../lib/today';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useScope } from '../../auth/useScope';
import { methods, isPaymentMethod } from '../../components/business/payment';
import type { BillRange } from './BillFilter';

export const flowPageSize = 30;
/** 各栋仅翻取尚未读完的一页。合并后每次最多展示已确定顺序的前 N 行。 */
export function useCashFlows(range: BillRange, kind: string, query: string) {
  const { scope, label } = useScope();
  const apartments = scope.apartments.filter(
    (a) => !range.building || range.building === a.apartmentId,
  );
  const ids = apartments.map((a) => a.apartmentId);
  const read = useInfiniteQuery({
    queryKey: [...scope.queryKey, 'cashFlows', ids, range, kind, query.trim()],
    initialPageParam: { page: 1, ids },
    queryFn: async ({ signal, pageParam }) =>
      Promise.all(
        pageParam.ids.map(async (id) => {
          const name = label(id);
          try {
            const request = { ...(await scope.enter(id)).request, signal };
            const { data } = await ledgerControllerFlows(
              {
                from: range.from,
                to: range.to,
                page: pageParam.page,
                pageSize: flowPageSize,
                keyword:
                  name.includes(query.trim()) ||
                  apartments
                    .find((a) => a.apartmentId === id)
                    ?.address.includes(query.trim())
                    ? ''
                    : query.trim(),
                direction:
                  kind === '收入' || kind === '支出' ? kind : undefined,
                kind: range.transaction || undefined,
                method: range.kind || undefined,
              },
              request,
            );
            return { id, name, data };
          } catch {
            return { id, name, data: null };
          }
        }),
      ),
    getNextPageParam: (last, pages) => {
      const next = last
        .filter((r) => r.data && r.data.total > flowPageSize * pages.length)
        .map((r) => r.id);
      return next.length ? { page: pages.length + 1, ids: next } : undefined;
    },
  });
  const pages = read.data?.pages ?? [];
  const first = pages[0] ?? [];
  const failed = pages.flat().filter((r) => !r.data);
  const sum = (k: 'income' | 'expense' | 'total') =>
    first.reduce((n, r) => n + (r.data?.[k] ?? 0), 0);
  const income = sum('income'),
    out = sum('expense'),
    total = sum('total');
  const all = pages
    .flat()
    .flatMap(
      ({ id, name, data }) =>
        data?.items.map((row) => ({
          id,
          name,
          row: {
            ...row,
            method: isPaymentMethod(row.method)
              ? methods[row.method]
              : '未指定',
          },
          key: [id, row.id, row.kind].join('/'),
          date: businessDay(row.at),
        })) ?? [],
    )
    .sort(
      (a, b) =>
        Date.parse(b.row.at) - Date.parse(a.row.at) ||
        b.row.id.localeCompare(a.row.id),
    );
  return { read, loadedPages: pages.length, failed, income, out, total, all };
}
