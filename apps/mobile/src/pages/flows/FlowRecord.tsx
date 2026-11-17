import { Card, Dialog } from 'antd-mobile';
import { UndoOutline } from 'antd-mobile-icons';
import {
  expenseName,
  type Disbursement,
  type Payment,
} from '@rental-hub/api-client';
import { formatDateTime, formatMoney } from '../../lib/format';
import { paymentMethodLabels } from '../../lib/labels';
import IconActionButton from '../../components/IconActionButton';
import StatusTag from '../../components/StatusTag';
import entityCardStyles from '../../components/EntityCard.module.css';
import flowRecordStyles from './flow-record.module.css';
import layoutStyles from '../../styles/layout.module.css';

/** 展示流水金额和状态，并提供详情与撤销入口。 */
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
  const subject = isPayment
    ? `${item.lease.room?.apartment?.name ?? ''} ${item.lease.room?.roomNo ?? ''} · ${item.lease.tenant?.name ?? ''}`
    : `${item.expense.apartment?.name ?? item.expense.masterLease?.apartment?.name ?? item.expense.payee ?? '公寓'} · ${expenseName(item.expense)}`;
  const amount = formatMoney(item.amount);
  const status = item.reversedAt
    ? '已撤销'
    : item.reversalOfId
      ? isPayment
        ? '撤销收款'
        : '撤销付款'
      : undefined;
  const subtitle = `${isPayment ? '收款' : '付款'} · ${formatDateTime(item.paidAt)} · ${paymentMethodLabels[item.method] ?? item.method}`;
  const showDetails = () =>
    void Dialog.alert({
      title: subject,
      confirmText: '关闭',
      content: (
        <div className={layoutStyles.listContent}>
          <strong>{amount}</strong>
          <p>{[status, subtitle, item.note].filter(Boolean).join(' · ')}</p>
          {item.reversedAt && <p>撤销时间 {formatDateTime(item.reversedAt)}</p>}
        </div>
      ),
    });

  return (
    <Card
      className={`${entityCardStyles.entityCard} ${flowRecordStyles.flowRecord}`}
    >
      <button
        type="button"
        className={flowRecordStyles.flowRecordDetails}
        aria-label={`查看流水详情 ${subject}`}
        aria-haspopup="dialog"
        onClick={showDetails}
      />
      <div className={flowRecordStyles.flowRecordLayout}>
        <div>
          <div className={flowRecordStyles.flowRecordHeading}>
            <strong className={flowRecordStyles.flowRecordAmount}>
              {amount}
            </strong>
            <h3 className={flowRecordStyles.flowRecordText}>{subject}</h3>
          </div>
          <div className={flowRecordStyles.flowRecordMeta}>
            <p className={flowRecordStyles.flowRecordText}>{subtitle}</p>
            {status && (
              <StatusTag
                className={flowRecordStyles.statusTag}
                status="REVERSED"
                label={status}
              />
            )}
          </div>
        </div>
        {canReverse && !status && item.amount > 0 && (
          <IconActionButton
            className={flowRecordStyles.iconActionButton}
            label="撤销记录"
            icon={<UndoOutline aria-hidden="true" />}
            color="danger"
            onClick={onReverse}
          />
        )}
      </div>
    </Card>
  );
}
