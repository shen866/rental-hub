import { Button, Popup } from 'antd-mobile';
import type {
  Deposit,
  DepositTransaction,
  DepositTransactionType,
  LandlordDepositDetailDto,
  LandlordDepositTransaction,
  LandlordDepositTransactionType,
} from '@rental-hub/api-client';
import { useId, useState } from 'react';
import { formatDateTime, formatMoney } from '../lib/format';
import {
  landlordDepositStatusLabels,
  paymentMethodLabels,
  tenantDepositStatusLabels,
} from '../lib/labels';
import AsyncContent from './AsyncContent';
import EntityCard from './EntityCard';
import EntityMetrics from './EntityMetrics';
import StatusTag from './StatusTag';
import layoutStyles from '../styles/layout.module.css';
import popupStyles from '../styles/popup.module.css';
import recordStyles from '../styles/record.module.css';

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

/** 在合同详情内查看各类押金和收付记录。 */
export default function ContractDepositRecords({
  deposits,
  loading = false,
  error,
  onRetry,
}: {
  deposits: (Deposit | LandlordDepositDetailDto)[];
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
}) {
  const [visible, setVisible] = useState(false);
  const titleId = useId();
  const close = () => setVisible(false);

  return (
    <>
      <Button
        size="small"
        fill="outline"
        aria-haspopup="dialog"
        aria-expanded={visible}
        onClick={() => setVisible(true)}
      >
        查看押金记录
      </Button>
      <Popup
        visible={visible}
        onClose={close}
        onMaskClick={close}
        showCloseButton
        bodyClassName={`${popupStyles.bottomSheetBody} ${popupStyles.bottomSheetBodyList}`}
        destroyOnClose
      >
        <div
          className={popupStyles.formPopup}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
        >
          <h2 className={popupStyles.popupTitle} id={titleId}>
            押金记录
          </h2>
          <AsyncContent
            loading={loading}
            error={error}
            empty={!deposits.length}
            onRetry={onRetry}
          >
            <div className={layoutStyles.entityList}>
              {deposits.map((deposit) => {
                const tenantDeposit = 'type' in deposit;
                const title = tenantDeposit
                  ? deposit.type === 'KEY'
                    ? '钥匙押金'
                    : '房租押金'
                  : '付房东押金';
                const statusLabel = tenantDeposit
                  ? tenantDepositStatusLabels[deposit.status]
                  : landlordDepositStatusLabels[deposit.status];
                const transactions: (
                  DepositTransaction | LandlordDepositTransaction
                )[] = deposit.transactions ?? [];
                return (
                  <EntityCard
                    key={deposit.id}
                    title={title}
                    status={
                      <StatusTag status={deposit.status} label={statusLabel} />
                    }
                  >
                    <EntityMetrics
                      items={[
                        {
                          label: '押金金额',
                          value: formatMoney(deposit.amount),
                        },
                        {
                          label: tenantDeposit ? '已收' : '已付',
                          value: formatMoney(deposit.paidAmount),
                        },
                        {
                          label: tenantDeposit ? '已退' : '已收回',
                          value: formatMoney(deposit.refundedAmount),
                        },
                        {
                          label: '已扣减',
                          value: formatMoney(deposit.deductedAmount),
                        },
                      ]}
                    />
                    <div
                      className={`${popupStyles.popupSection} ${recordStyles.recordList}`}
                    >
                      {transactions.length ? (
                        transactions.map((transaction) => (
                          <div
                            className={recordStyles.recordRow}
                            key={transaction.id}
                          >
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
                  </EntityCard>
                );
              })}
            </div>
          </AsyncContent>
        </div>
      </Popup>
    </>
  );
}
