import { Dialog, SwipeAction } from 'antd-mobile';
import {
  expenseName,
  receiptLabels,
  type Disbursement,
  type Payment,
} from '@rental-hub/api-client';
import { formatDateTime, formatMoney } from '../../lib/format';
import { paymentMethodLabels } from '../../lib/labels';
import StatusTag from '../../components/StatusTag';
import flowRecordStyles from './flow-record.module.css';
import layoutStyles from '../../styles/layout.module.css';
import recordStyles from '../../styles/record.module.css';

/** 展示流水金额和状态，并提供详情与滑动撤销入口。 */
export default function FlowRecord({
  item,
  canReverse,
  onReverse,
}: {
  item: Payment | Disbursement;
  canReverse: boolean;
  onReverse: () => void;
}) {
  const isPayment = 'lease' in item;
  const receipt = isPayment ? receiptLabels(item) : null;
  const location = isPayment
    ? [item.lease.room?.apartment?.name, item.lease.room?.roomNo]
        .filter(Boolean)
        .join(' ')
    : '';
  const tenant = isPayment ? item.lease.tenant?.name : undefined;
  const subject = isPayment
    ? [location, tenant].filter(Boolean).join(' · ')
    : `${item.expense.apartment?.name ?? item.expense.masterLease?.apartment?.name ?? item.expense.payee ?? '公寓'} · ${expenseName(item.expense)}`;
  const receiptSubject =
    location && receipt?.name.startsWith(`${location} · `) ? tenant : subject;
  const amount = formatMoney(item.amount);
  const status = item.reversedAt
    ? '已撤销'
    : item.reversalOfId
      ? isPayment
        ? '撤销收款'
        : '撤销付款'
      : undefined;
  const reversible = canReverse && !status && item.amount > 0;
  const subtitle = `${isPayment ? '收款' : '付款'} · ${formatDateTime(item.paidAt)} · ${paymentMethodLabels[item.method] ?? item.method}`;
  const details = (
    <div className={layoutStyles.listContent}>
      <strong>{amount}</strong>
      {receipt && receiptSubject && <p>{receiptSubject}</p>}
      {receipt && (
        <p>
          费用分类 {receipt.classification} · 账单来源 {receipt.source}
        </p>
      )}
      <p>{[status, subtitle, item.note].filter(Boolean).join(' · ')}</p>
      {item.reversedAt && <p>撤销时间 {formatDateTime(item.reversedAt)}</p>}
    </div>
  );

  /** 打开流水详情，并提供非滑动的撤销入口。 */
  const showDetails = () => {
    if (reversible) {
      void Dialog.confirm({
        title: receipt?.name ?? subject,
        content: details,
        confirmText: '撤销记录',
        cancelText: '关闭',
      }).then((confirmed) => {
        if (confirmed) onReverse();
      });
      return;
    }
    void Dialog.alert({
      title: receipt?.name ?? subject,
      confirmText: '关闭',
      content: details,
    });
  };

  return (
    <SwipeAction
      className={recordStyles.swipeRecord}
      rightActions={
        reversible
          ? [
              {
                key: 'reverse',
                text: '撤销',
                color: 'danger',
                onClick: onReverse,
              },
            ]
          : []
      }
    >
      <div className={flowRecordStyles.flowRecord}>
        <button
          type="button"
          className={flowRecordStyles.flowRecordDetails}
          aria-label={`查看流水详情 ${subject}`}
          aria-haspopup="dialog"
          onClick={showDetails}
        />
        <div className={flowRecordStyles.flowRecordLayout}>
          <div className={flowRecordStyles.flowRecordHeading}>
            <strong className={flowRecordStyles.flowRecordAmount}>
              {amount}
            </strong>
            <h3 className={flowRecordStyles.flowRecordText}>
              {receipt?.name ?? subject}
            </h3>
          </div>
          <div className={flowRecordStyles.flowRecordMeta}>
            <p className={flowRecordStyles.flowRecordText}>
              {[receipt && receiptSubject, subtitle]
                .filter(Boolean)
                .join(' · ')}
            </p>
            {status && (
              <StatusTag
                className={flowRecordStyles.statusTag}
                status="REVERSED"
                label={status}
              />
            )}
          </div>
        </div>
      </div>
    </SwipeAction>
  );
}
