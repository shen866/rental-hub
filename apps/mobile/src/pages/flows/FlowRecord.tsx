import { Card, Dialog } from 'antd-mobile';
import { UndoOutline } from 'antd-mobile-icons';
import type { Disbursement, Payment } from '@rental-hub/api-client';
import { formatDateTime, formatMoney } from '../../lib/format';
import { paymentMethodLabels } from '../../lib/labels';
import IconActionButton from '../../components/IconActionButton';
import StatusTag from '../../components/StatusTag';
import './flow-record.css';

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
    : `${item.expense.apartment?.name ?? item.expense.masterLease?.apartment?.name ?? ''} · ${item.expense.expenseCategory ?? item.expense.payee ?? '应付费用'}`;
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
        <div className="list-content">
          <strong>{amount}</strong>
          <p>{[status, subtitle, item.note].filter(Boolean).join(' · ')}</p>
          {item.reversedAt && <p>撤销时间 {formatDateTime(item.reversedAt)}</p>}
        </div>
      ),
    });

  return (
    <Card className="entity-card flow-record">
      <button
        type="button"
        className="flow-record-details"
        aria-label={`查看流水详情 ${subject}`}
        aria-haspopup="dialog"
        onClick={showDetails}
      />
      <div className="flow-record-layout">
        <div className="flow-record-description">
          <div className="flow-record-heading">
            <strong className="flow-record-amount">{amount}</strong>
            <h3 className="flow-record-text">{subject}</h3>
          </div>
          <div className="flow-record-meta">
            <p className="flow-record-text">{subtitle}</p>
            {status && <StatusTag status="REVERSED" label={status} />}
          </div>
        </div>
        {canReverse && !status && item.amount > 0 && (
          <IconActionButton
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
