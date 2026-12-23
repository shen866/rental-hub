import { ledgerControllerOverview } from '@rental-hub/api-client';
import { useQueries } from '@tanstack/react-query';
import { useScope } from '../../auth/useScope';
import { shiftDay } from '../../components/ui';

const historyMonths = 3;
export function useJournalHistory(
  period: string,
  apt: string,
  past: boolean,
  apartments: { apartmentId: string }[],
) {
  const { scope } = useScope();
  const months: string[] = [];
  if (past && /^\d{4}-(0[1-9]|1[0-2])$/.test(period)) {
    for (let i = 0; i < historyMonths; i++)
      months.push(shiftDay((months.at(-1) ?? period) + '-01', -1).slice(0, 7));
  }
  const history = useQueries({
    queries: months.map((month) => ({
      queryKey: [...scope.queryKey, 'ledgerPast', apt, month],
      queryFn: async () =>
        Promise.all(
          apartments.map(
            async (a) =>
              (
                await ledgerControllerOverview(
                  { period: month },
                  (await scope.enter(a.apartmentId)).request,
                )
              ).data,
          ),
        ),
    })),
  });
  return { months, history };
}
