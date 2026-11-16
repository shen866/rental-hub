import {
  useBillsControllerOverdueSummary,
  useBillsControllerPendingSummary,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import DescriptionList from '../../components/DescriptionList';
import Section from '../../components/Section';
import { formatMoney } from '../../lib/format';
import '../../components/finance-summary-card.css';

/** 展示全部账期的未结应收、当日到期和逾期金额。 */
export default function BillReceivablesCard() {
  const pending = useBillsControllerPendingSummary();
  const overdue = useBillsControllerOverdueSummary();
  const pendingData = pending.data?.data;
  const overdueData = overdue.data?.data;

  return (
    <Section
      title="应收汇总"
      className="finance-summary-card"
      extra={<span className="metric-label">全部账期</span>}
    >
      <AsyncContent
        loading={pending.isLoading || overdue.isLoading}
        error={pending.error ?? overdue.error}
        empty={!pendingData || !overdueData}
        onRetry={() => {
          void pending.refetch();
          void overdue.refetch();
        }}
      >
        {pendingData && overdueData && (
          <DescriptionList
            items={[
              {
                label: '未结净应收',
                value: formatMoney(pendingData.pendingAmount),
              },
              {
                label: '未结账单',
                value: `${pendingData.pendingCount} 笔`,
              },
              {
                label: `今日到期 · ${pendingData.dueTodayCount} 笔`,
                value: formatMoney(pendingData.dueTodayAmount),
              },
              {
                label: `已逾期 · ${overdueData.totalCount} 笔`,
                value: formatMoney(overdueData.totalAmount),
              },
            ]}
          />
        )}
      </AsyncContent>
    </Section>
  );
}
