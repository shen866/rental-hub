import { useExpensesControllerSummary } from '@rental-hub/api-client';
import { useState } from 'react';
import { Input } from '../../components/FieldControls';
import AsyncContent from '../../components/AsyncContent';
import Section from '../../components/Section';
import { formatMoney, today } from '../../lib/format';

export default function ExpenseSummaryCard({
  apartmentId,
}: {
  apartmentId?: string;
}) {
  const [period, setPeriod] = useState(today().slice(0, 7));
  const query = useExpensesControllerSummary({
    period,
    ...(apartmentId ? { apartmentId } : {}),
  });
  const summary = query.data?.data;

  return (
    <Section title={`${period} 支出汇总`}>
      <Input type="month" value={period} onChange={setPeriod} />
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty={!summary}
        onRetry={() => void query.refetch()}
      >
        {summary && (
          <div className="record-list">
            <div className="record-row">
              <span>房租 · 本期应付</span>
              <strong>{formatMoney(Number(summary.rent.payable))}</strong>
            </div>
            <div className="record-row">
              <span>房租 · 本期已付</span>
              <strong>{formatMoney(Number(summary.rent.paid))}</strong>
            </div>
            <div className="record-row">
              <span>水电 · 实际支付</span>
              <strong>{formatMoney(Number(summary.utility.paid))}</strong>
            </div>
            <div className="record-row">
              <span>手工支出 · 实际支付</span>
              <strong>{formatMoney(Number(summary.other.paid))}</strong>
            </div>
          </div>
        )}
      </AsyncContent>
    </Section>
  );
}
