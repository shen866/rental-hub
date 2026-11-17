import type { BillAudit, BillDetailResponseDto } from '@rental-hub/api-client';
import DetailListSection from '../../components/DetailListSection';
import EntityCard from '../../components/EntityCard';
import EntityMetrics from '../../components/EntityMetrics';
import AsyncContent from '../../components/AsyncContent';
import { paymentMethodLabels } from '../../lib/labels';
import { formatDate, formatDateTime, formatMoney } from '../../lib/format';
import layoutStyles from '../../styles/layout.module.css';
import recordStyles from '../../styles/record.module.css';

export const billDetailTabs = [
  { key: 'detail', title: '账单明细' },
  { key: 'history', title: '变更历史' },
  { key: 'payments', title: '核销记录' },
];

/** 保留对应页签的记录标题，账单记录直接呈现在详情底部。 */
export default function BillDetailRecords({
  bill,
  activeTab,
  history,
}: {
  bill: BillDetailResponseDto;
  activeTab: string;
  history: {
    data?: BillAudit[];
    isLoading: boolean;
    error: unknown;
    refetch: () => void;
  };
}) {
  return (
    <DetailListSection
      title={
        billDetailTabs.find((tab) => tab.key === activeTab)?.title ??
        billDetailTabs[0].title
      }
    >
      {activeTab === 'history' ? (
        <AsyncContent
          loading={history.isLoading}
          error={history.error}
          empty={!history.data.length}
          onRetry={() => void history.refetch()}
        >
          <div className={layoutStyles.entityList}>
            {(history.data ?? []).map((item) => (
              <EntityCard
                key={item.id}
                title={item.action}
                subtitle={formatDateTime(item.createdAt)}
              >
                <p className={recordStyles.recordRowDescription}>
                  {item.reason}
                </p>
              </EntityCard>
            ))}
          </div>
        </AsyncContent>
      ) : activeTab === 'payments' ? (
        <AsyncContent loading={false} empty={!bill.payments.length}>
          <div className={layoutStyles.entityList}>
            {bill.payments.map((payment) => (
              <EntityCard
                key={payment.id}
                title={paymentMethodLabels[payment.method] ?? payment.method}
                subtitle={formatDateTime(payment.paidAt)}
              >
                <EntityMetrics
                  items={[
                    {
                      label: '收款金额',
                      value: formatMoney(payment.amount),
                    },
                    {
                      label: '核销金额',
                      value: formatMoney(
                        payment.allocations?.reduce(
                          (sum, allocation) => sum + allocation.amount,
                          0,
                        ),
                      ),
                    },
                  ]}
                />
              </EntityCard>
            ))}
          </div>
        </AsyncContent>
      ) : (
        <div className={recordStyles.recordList}>
          {bill.items.map((item) => (
            <div
              className={`${recordStyles.recordRow} ${recordStyles.recordRowMain}`}
              key={item.id}
            >
              <div>
                <div className={recordStyles.recordRowTitle}>{item.name}</div>
                <div className={recordStyles.recordRowDescription}>
                  {item.confirmation === 'CONFIRMED' ? '金额已确认' : '待确认'}{' '}
                  · {formatDate(item.periodStart)}
                </div>
              </div>
              <span className={recordStyles.recordRowAmount}>
                {formatMoney(item.amount)}
              </span>
            </div>
          ))}
        </div>
      )}
    </DetailListSection>
  );
}
