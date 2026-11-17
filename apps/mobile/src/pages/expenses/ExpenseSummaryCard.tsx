import { useExpensesControllerSummary } from '@rental-hub/api-client';
import { useState } from 'react';
import AsyncContent from '../../components/AsyncContent';
import DescriptionList from '../../components/DescriptionList';
import MonthField from '../../components/MonthField';
import Section from '../../components/Section';
import { currentMonth, formatMoney } from '../../lib/format';
import financeSummaryStyles from '../../components/FinanceSummaryCard.module.css';

export default function ExpenseSummaryCard({
  apartmentId,
}: {
  apartmentId?: string;
}) {
  const [period, setPeriod] = useState(currentMonth);
  const query = useExpensesControllerSummary({
    period,
    ...(apartmentId ? { apartmentId } : {}),
  });
  const summary = query.data?.data;

  return (
    <Section
      title="支出汇总"
      className={financeSummaryStyles.financeSummaryCard}
      extra={
        <MonthField
          className={financeSummaryStyles.monthField}
          value={period}
          onChange={setPeriod}
        />
      }
    >
      <AsyncContent
        className={financeSummaryStyles.stateContainer}
        loading={query.isLoading}
        error={query.error}
        empty={!summary}
        onRetry={() => void query.refetch()}
      >
        {summary && (
          <DescriptionList
            className={financeSummaryStyles.descriptionGrid}
            items={[
              {
                label: '房租应付',
                value: formatMoney(Number(summary.rent.payable)),
              },
              {
                label: '房租已付',
                value: formatMoney(Number(summary.rent.paid)),
              },
              {
                label: '水电实付',
                value: formatMoney(Number(summary.utility.paid)),
              },
              {
                label: '手工支出实付',
                value: formatMoney(Number(summary.other.paid)),
              },
            ]}
          />
        )}
      </AsyncContent>
    </Section>
  );
}
