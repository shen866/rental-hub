import { Tag, Card } from 'antd-mobile';
import type {
  Deposit,
  DepositTransaction,
  DepositTransactionType,
  LandlordDepositDetailDto,
  LandlordDepositTransaction,
  LandlordDepositTransactionType,
} from '@rental-hub/api-client';
import { mobileStatusColor } from '../../lib/status-color';
import { formatDateTime, formatMoney } from '../../lib/format';
import {
  landlordDepositStatusLabels,
  paymentMethodLabels,
  tenantDepositStatusLabels,
} from '../../lib/labels';
import metricStyles from '../../styles/metric.module.css';
import statusStyles from '../../styles/status-tag.module.css';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';
import recordStyles from '../../styles/record.module.css';
import styles from './DepositCard.module.css';

const transactionLabels: Record<
  DepositTransactionType | LandlordDepositTransactionType,
  string
> = {
  CHARGE: '收取押金',
  REFUND: '退还押金',
  PAY: '支付给房东',
  RECOVER: '收回押金',
  DEDUCT: '扣减押金',
};

/** 押金卡片汇总余额状态，内部收付流水使用连续记录列表。 */
export default function DepositCard({
  deposit,
  subject,
}: {
  deposit: Deposit | LandlordDepositDetailDto;
  subject?: string;
}) {
  const tenantDeposit = 'type' in deposit;
  const title = tenantDeposit
    ? deposit.type === 'KEY'
      ? '钥匙押金'
      : '房租押金'
    : '付房东押金';
  const statusLabel = tenantDeposit
    ? tenantDepositStatusLabels[deposit.status]
    : landlordDepositStatusLabels[deposit.status];
  const transactions: (DepositTransaction | LandlordDepositTransaction)[] =
    deposit.transactions ?? [];

  return (
    <Card className={styles.depositCard} bodyClassName={styles.cardBody}>
      <article>
        <header className={styles.cardHeader}>
          <h3>{subject ? `${subject} · ${title}` : title}</h3>
          <Tag
            className={statusStyles.statusTag}
            color={mobileStatusColor(deposit.status)}
            fill="outline"
          >
            {statusLabel}
          </Tag>
        </header>
        <div className={styles.available}>
          <span>可用额</span>
          <strong>
            {formatMoney(
              deposit.paidAmount -
                deposit.deductedAmount -
                deposit.refundedAmount,
            )}
          </strong>
        </div>
        <div className={metricStyles.entityMetrics}>
          {[
            { label: '押金金额', value: formatMoney(deposit.amount) },
            {
              label: tenantDeposit ? '已收' : '已付',
              value: formatMoney(deposit.paidAmount),
            },
            {
              label: tenantDeposit ? '已退' : '已收回',
              value: formatMoney(deposit.refundedAmount),
            },
            { label: '已扣减', value: formatMoney(deposit.deductedAmount) },
          ].map(({ label, value }) => (
            <div className={metricStyles.metric} key={label}>
              <span className={metricStyles.metricLabel}>{label}</span>
              <strong className={metricStyles.metricValue}>{value}</strong>
            </div>
          ))}
        </div>
        <div
          className={`${popupStyles.popupSection} ${recordStyles.recordList}`}
        >
          {transactions.length ? (
            transactions.map((transaction) => (
              <div className={recordStyles.recordRow} key={transaction.id}>
                <div className={recordStyles.recordRowMain}>
                  <span>{transactionLabels[transaction.type]}</span>
                  <strong className={recordStyles.recordRowAmount}>
                    {formatMoney(transaction.amount)}
                  </strong>
                </div>
                <p className={recordStyles.recordRowDescription}>
                  {formatDateTime(
                    'paidAt' in transaction
                      ? transaction.paidAt
                      : transaction.createdAt,
                  )}
                  {transaction.method
                    ? ` · ${paymentMethodLabels[transaction.method] ?? transaction.method}`
                    : ''}
                  {transaction.note ? ` · ${transaction.note}` : ''}
                </p>
              </div>
            ))
          ) : (
            <p className={layoutStyles.emptyHint}>暂无收付记录</p>
          )}
        </div>
      </article>
    </Card>
  );
}
