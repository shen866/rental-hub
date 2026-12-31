import { monthLabel } from '../../lib/today';
import { Notice } from '../../components/business';
import { Button, Card, Drawer } from '../../components/ui';
import { money } from '../../lib/money';
import { cents } from './journalMetrics';
import { useJournalHistory } from './useJournalHistory';

export function LedgerHistory({
  period,
  apt,
  apartments,
  select,
  close,
}: {
  period: string;
  apt: string;
  apartments: { apartmentId: string }[];
  select: (period: string) => void;
  close: () => void;
}) {
  const { months, history } = useJournalHistory(period, apt, apartments);
  return (
    <Drawer size="large" title="历史月报" grouped onClose={close}>
      {history.map((q, i) => {
        const month = months[i];
        if (q.error)
          return (
            <Notice
              key={month}
              error={q.error}
              message={monthLabel(month) + ' 月报读取失败'}
              busy={q.isFetching}
              retry={() => void q.refetch()}
            />
          );
        const rows = q.data;
        if (!rows || q.isFetching)
          return <Card key={month}>{monthLabel(month)} 核对中…</Card>;
        function amount(
          key: 'grossProfit' | 'receivable' | 'payable' | 'writeOffLoss',
        ) {
          return money(rows.reduce((v, r) => v + cents(r[key]), 0) / 100);
        }
        return (
          <Card key={month} stack className="tw:tabular-nums tw:wrap-anywhere">
            <h3>{monthLabel(month)}</h3>
            <strong>经营毛利 {amount('grossProfit')}</strong>
            <small>
              应收 {amount('receivable')} · 应付 {amount('payable')} · 核销损失{' '}
              {amount('writeOffLoss')}
            </small>
            <Button appearance="soft" onClick={() => select(month)}>
              查看月报
            </Button>
          </Card>
        );
      })}
    </Drawer>
  );
}
