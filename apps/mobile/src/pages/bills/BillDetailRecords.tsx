import { receivableItemClassification } from '@rental-hub/api-client';
import type { BillAudit, BillDetailResponseDto } from '@rental-hub/api-client';
import { Tag } from 'antd-mobile';
import { useState } from 'react';
import DetailListSection from '../../components/DetailListSection';
import AsyncContent from '../../components/AsyncContent';
import { Tabs } from '../../components/FieldControls';
import { paymentMethodLabels } from '../../lib/labels';
import { formatDate, formatDateTime, formatMoney } from '../../lib/format';
import recordStyles from '../../styles/record.module.css';
import styles from './bill-detail.module.css';

const billRecordTabs = [
  { key: 'history', title: '变更历史' },
  { key: 'payments', title: '核销记录' },
];

/** 固定展示账单明细，并在底部切换变更历史与核销记录。 */
export default function BillDetailRecords({
  bill,
  history,
}: {
  bill: BillDetailResponseDto;
  history: {
    data?: BillAudit[];
    isLoading: boolean;
    error: unknown;
    refetch: () => void;
  };
}) {
  const [activeTab, setActiveTab] = useState(billRecordTabs[0].key);

  return (
    <>
      <DetailListSection
        title="账单明细"
        headingClassName={styles.billItemsHeading}
      >
        <div className={recordStyles.recordList}>
          {bill.items.map((item) => (
            <div
              className={`${recordStyles.recordRow} ${recordStyles.recordRowMain} ${styles.billItemRow}`}
              key={item.id}
            >
              <div className={styles.billItem}>
                <div className={styles.billItemHeader}>
                  <div
                    className={`${recordStyles.recordRowTitle} ${styles.billItemName}`}
                  >
                    {item.name}
                  </div>
                  <Tag fill="outline">
                    {receivableItemClassification(item, bill.source)}
                  </Tag>
                  <Tag
                    color={
                      item.confirmation === 'CONFIRMED' ? 'success' : 'warning'
                    }
                    fill="outline"
                  >
                    {item.confirmation === 'CONFIRMED'
                      ? '金额已确认'
                      : '待确认'}
                  </Tag>
                </div>
                <div
                  className={`${recordStyles.recordRowDescription} ${styles.billItemDescription}`}
                >
                  {formatDate(item.periodStart)} ~ {formatDate(item.periodEnd)}
                </div>
              </div>
              <span
                className={`${recordStyles.recordRowAmount} ${styles.billItemAmount}`}
              >
                {formatMoney(item.amount)}
              </span>
            </div>
          ))}
        </div>
      </DetailListSection>
      <section>
        <Tabs
          stretch
          autoScroll={false}
          activeKey={activeTab}
          onChange={setActiveTab}
        >
          {billRecordTabs.map(({ key, title }) => (
            <Tabs.Tab key={key} title={title} />
          ))}
        </Tabs>
        {activeTab === 'history' ? (
          <AsyncContent
            loading={history.isLoading}
            error={history.error}
            empty={!history.data?.length}
            onRetry={() => void history.refetch()}
          >
            <div className={recordStyles.recordList}>
              {(history.data ?? []).map((item) => (
                <div className={recordStyles.recordRow} key={item.id}>
                  <div className={recordStyles.recordRowMain}>
                    <strong className={recordStyles.recordRowTitle}>
                      {item.action}
                    </strong>
                    <time className={recordStyles.recordRowDescription}>
                      {formatDateTime(item.createdAt)}
                    </time>
                  </div>
                  <p className={recordStyles.recordRowDescription}>
                    {item.reason}
                  </p>
                </div>
              ))}
            </div>
          </AsyncContent>
        ) : (
          <AsyncContent loading={false} empty={!bill.payments.length}>
            <div className={recordStyles.recordList}>
              {bill.payments.map((payment) => (
                <div className={recordStyles.recordRow} key={payment.id}>
                  <div className={recordStyles.recordRowMain}>
                    <div>
                      <div className={recordStyles.recordRowTitle}>
                        {paymentMethodLabels[payment.method] ?? payment.method}
                      </div>
                      <div className={recordStyles.recordRowDescription}>
                        {formatDateTime(payment.paidAt)}
                      </div>
                    </div>
                    <strong className={recordStyles.recordRowAmount}>
                      {formatMoney(payment.amount)}
                    </strong>
                  </div>
                  <p className={recordStyles.recordRowDescription}>
                    核销金额{' '}
                    {formatMoney(
                      payment.allocations?.reduce(
                        (sum, allocation) => sum + allocation.amount,
                        0,
                      ),
                    )}
                  </p>
                </div>
              ))}
            </div>
          </AsyncContent>
        )}
      </section>
    </>
  );
}
