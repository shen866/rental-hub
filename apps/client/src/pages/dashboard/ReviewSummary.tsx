import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  createOperatingSession,
  ledgerControllerOverview,
} from '@rental-hub/api-client';
import { Button } from '@rental-hub/ui';
import { useScope, TaskScope } from '../../auth/useScope';
import { Notice } from '../../components/business';
import { money } from '../../lib/money';
import { today } from '../../lib/today';
import { RoomReviewLinks } from '../ledger/RoomReviewLinks';
import { cents } from '../ledger/journalMetrics';
import { MonthlyReportCard } from './MonthlyReportCard';
import { Welcome } from './Welcome';
export function ReviewSummary({ only }: { only: boolean }) {
  const { selection, scope } = useScope();
  const navigate = useNavigate();
  const period = today().slice(0, 7);
  const query = useQuery({
    queryKey: [...scope.queryKey, 'review-summary', period],
    retry: false,
    queryFn: async ({ signal }) => {
      const report = await createOperatingSession().select({
        type: selection.type,
        id: selection.id,
        permission: 'ledger:view',
      });
      const results = await Promise.allSettled(
        report.apartments.map(async (a) => {
          const { request } = await report.enter(a.apartmentId);
          return (
            await ledgerControllerOverview({ period }, { ...request, signal })
          ).data;
        }),
      );
      const failed = report.apartments.filter(
        (_, i) => results[i].status === 'rejected',
      );
      const rows = results.flatMap((r) =>
        r.status === 'fulfilled' ? [r.value] : [],
      );
      return { report, rows, failed };
    },
  });
  if (query.error)
    return <Notice error={query.error} retry={() => void query.refetch()} />;
  if (!query.data)
    return <MonthlyReportCard only={only} period={period} loading />;
  const { report, rows, failed } = query.data;
  if (!report.apartments.length)
    return only ? <Welcome group={selection.type === 'GROUP'} /> : null;
  const totals = failed.length
    ? undefined
    : {
        profit: rows.reduce((n, r) => n + cents(r.grossProfit), 0) / 100,
        cash:
          rows.reduce((n, r) => n + cents(r.received) - cents(r.paid), 0) / 100,
        remaining: rows.reduce((n, r) => n + cents(r.remaining), 0) / 100,
      };
  return (
    <TaskScope.Provider value={report}>
      <MonthlyReportCard
        key={JSON.stringify([selection.type, selection.id, only])}
        only={only}
        period={period}
        totals={totals}
      >
        {failed.length > 0 && (
          <>
            <Notice
              message={
                failed.map((a) => a.name).join('、') + ' 读取失败，已隐藏合计'
              }
              retry={() => void query.refetch()}
            />
            {rows.map((r) => (
              <p key={r.rows[0]?.apartmentId}>
                {r.rows[0]?.apartmentName} · 经营毛利 {money(r.grossProfit)}
              </p>
            ))}
          </>
        )}
        {only &&
          rows.map((r) => {
            const a = r.rows[0];
            if (
              !a ||
              !report.apartments.some(
                (m) =>
                  m.apartmentId === a.apartmentId &&
                  m.permissions.some((p) => p === 'ledger:rooms' || p === '*'),
              )
            )
              return null;
            return (
              <p key={a.apartmentId}>
                {a.apartmentName} · 当前在租 {r.occupiedRoomCount} /{' '}
                {r.totalRoomCount} 间
              </p>
            );
          })}
        <Button
          appearance="link"
          onClick={() => void navigate('/ledger?period=' + period)}
        >
          查看完整月报
        </Button>
      </MonthlyReportCard>
      {only && <RoomReviewLinks />}
    </TaskScope.Provider>
  );
}
