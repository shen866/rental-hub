import {
  ledgerControllerExportJournal,
  ledgerControllerJournal,
} from '@rental-hub/api-client';
import { useMutation, useQueries } from '@tanstack/react-query';
import { useScope } from '../../auth/useScope';
import { reconciled, matches } from './journalMetrics';
import { downloadJournal } from './journalExport';

/** 对账与导出均限定在所选公寓，导出前重新读取并核对快照。 */
export function useJournals(period: string, apt: string, category: string) {
  const { scope, label, can } = useScope();
  const validPeriod = /^\d{4}-(0[1-9]|1[0-2])$/.test(period);
  const apartments = scope.apartments.filter(
    (a) => !apt || apt === a.apartmentId,
  );
  const queries = useQueries({
    queries: (validPeriod ? apartments : []).map((a) => ({
      queryKey: [...scope.queryKey, a.apartmentId, 'journal', period],
      retry: false,
      queryFn: async ({ signal }: { signal: AbortSignal }) =>
        (
          await ledgerControllerJournal(
            { period },
            { ...(await scope.enter(a.apartmentId)).request, signal },
          )
        ).data,
    })),
  });
  const checked = queries.map((q, i) =>
    q.data && !q.error && reconciled(q.data, apartments[i].apartmentId, period)
      ? q.data
      : null,
  );
  const missing = queries.flatMap((q, i) =>
    q.isError || (q.isSuccess && !checked[i])
      ? [label(apartments[i].apartmentId, apartments[i].name)]
      : [],
  );
  const journals = checked.filter((j) => j !== null);
  const totals = journals.map((j) => j.totals);
  const complete =
    apartments.length > 0 && journals.length === apartments.length;
  const ready = complete && !queries.some((q) => q.isFetching);
  const entries = journals
    .flatMap((j) =>
      j.entries.map((e) => ({
        ...e,
        id: j.totals.apartmentId,
        name: label(j.totals.apartmentId, j.totals.apartmentName),
      })),
    )
    .filter((e) => matches(category, e.category))
    .sort((a, b) => b.day.localeCompare(a.day));
  const allowed = apartments.every((a) => can(a.apartmentId, 'data:export'));
  const exporting = useMutation({
    mutationFn: async () => {
      const fresh = await Promise.all(
        apartments.map(
          async (a) =>
            (
              await ledgerControllerExportJournal(
                { period },
                (await scope.enter(a.apartmentId)).request,
              )
            ).data,
        ),
      );
      if (
        !fresh.every((j, i) =>
          reconciled(j, apartments[i].apartmentId, period),
        ) ||
        JSON.stringify(journals) !== JSON.stringify(fresh)
      )
        throw Error('经营数据有变，请刷新后核对');
      downloadJournal(period, fresh, category);
    },
  });
  return {
    validPeriod,
    apartments,
    missing,
    totals,
    ready,
    complete,
    entries,
    allowed,
    exporting,
  };
}
