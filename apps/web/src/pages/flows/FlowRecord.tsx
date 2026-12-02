import dayjs from 'dayjs';
import { CloseOutline, RightOutline, UndoOutline } from 'antd-mobile-icons';
import { Button, Popup, Tag } from 'antd-mobile';
import { useState } from 'react';
import {
  expenseName,
  receiptLabels,
  type Disbursement,
  type Payment,
} from '@rental-hub/api-client';
import ActionCard from '../../components/ActionCard';
import { mobileStatusColor } from '../../lib/status-color';
import RecordActions from '../../components/RecordActions';
import { formatDateTime, formatMoney } from '../../lib/format';
import { paymentMethodLabels } from '../../lib/labels';
import DescriptionList from '../../components/DescriptionList';
import statusStyles from '../../styles/status-tag.module.css';
import flowRecordStyles from './FlowRecord.module.css';
import popupStyles from '../../styles/popup.module.css';

/** 展示流水金额和状态，并提供详情与滑动撤销入口。 */
export default function FlowRecord({
  item,
  desktop,
  canReverse,
  onReverse,
}: {
  desktop: boolean;
  item: Payment | Disbursement;
  canReverse: boolean;
  onReverse: () => void;
}) {
  const [detailsOpen, setDetailsOpen] = useState(false);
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
  const direction = isPayment ? '收款' : '付款';
  const method = paymentMethodLabels[item.method] ?? item.method;
  const amount = formatMoney(item.amount);
  const amountClassName = `${flowRecordStyles.flowRecordAmount} ${
    isPayment ? flowRecordStyles.incomeAmount : flowRecordStyles.expenseAmount
  }`;
  const status = item.reversedAt
    ? '已撤销'
    : item.reversalOfId
      ? isPayment
        ? '撤销收款'
        : '撤销付款'
      : undefined;
  const reversible = canReverse && !status && item.amount > 0;
  const detailItems = [
    ...(receipt
      ? [
          { label: '账单名称', value: receipt.name },
          { label: '公寓房间', value: location || '—' },
          { label: '租客', value: tenant || '—' },
          { label: '账单分类', value: receipt.classification },
          { label: '账单来源', value: receipt.source },
        ]
      : [{ label: '费用', value: subject }]),
    { label: '支付时间', value: formatDateTime(item.paidAt) },
    {
      label: '支付方式',
      value: method,
    },
    ...(item.note ? [{ label: '备注', value: item.note }] : []),
    ...(item.reversedAt
      ? [{ label: '撤销时间', value: formatDateTime(item.reversedAt) }]
      : []),
  ];
  const details = (
    <>
      <div className={flowRecordStyles.flowRecordDetailHeader}>
        <strong
          className={`${amountClassName} ${flowRecordStyles.flowRecordDetailAmount}`}
        >
          {amount}
        </strong>
        <div className={flowRecordStyles.flowRecordDetailTags}>
          <Tag color={isPayment ? 'success' : 'danger'} fill="outline">
            {isPayment ? '收款' : '付款'}
          </Tag>
          {status && (
            <Tag
              className={statusStyles.statusTag}
              color={mobileStatusColor('REVERSED')}
              fill="outline"
            >
              {status}
            </Tag>
          )}
        </div>
      </div>
      <DescriptionList
        className={flowRecordStyles.flowRecordDetailFields}
        items={detailItems}
      />
    </>
  );
  const closeDetails = () => setDetailsOpen(false);

  return (
    <>
      {desktop ? (
        <tr>
          <td>
            <Tag color={isPayment ? 'success' : 'primary'} fill="outline">
              {isPayment ? '收款' : '付款'}
            </Tag>
            {status && <small>{status}</small>}
          </td>
          <td>
            <strong>{subject}</strong>
            {receipt && <small>{receipt.source}</small>}
          </td>
          <td>
            <time dateTime={item.paidAt}>{formatDateTime(item.paidAt)}</time>
          </td>
          <td className={amountClassName}>{amount}</td>
          <td>
            <Button
              size="small"
              aria-label={`查看流水详情 ${subject}`}
              onClick={() => setDetailsOpen(true)}
            >
              详情
            </Button>
          </td>
        </tr>
      ) : (
        <RecordActions
          className={flowRecordStyles.entry}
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
          <ActionCard
            bodyClassName={flowRecordStyles.entryBody}
            aria-label={`查看流水详情 ${direction} ${amount} ${subject} ${status ?? ''}`}
            aria-haspopup="dialog"
            onOpen={() => setDetailsOpen(true)}
          >
            <span className={flowRecordStyles.entryHeading}>
              <span
                className={
                  isPayment ? flowRecordStyles.received : flowRecordStyles.paid
                }
              >
                {direction}
              </span>
              {status && (
                <Tag fill="outline" color={mobileStatusColor('REVERSED')}>
                  {status}
                </Tag>
              )}
              <strong className={amountClassName}>{amount}</strong>
            </span>
            <span className={flowRecordStyles.entrySubject}>
              {subject || receipt?.name || '—'}
            </span>
            <span className={flowRecordStyles.entryMeta}>
              <time dateTime={item.paidAt}>
                {dayjs(item.paidAt).format('HH:mm')}
              </time>
              <span>
                {[method, receipt?.source].filter(Boolean).join(' · ')}
              </span>
              <RightOutline aria-hidden="true" />
            </span>
          </ActionCard>
        </RecordActions>
      )}
      <Popup
        visible={detailsOpen}
        onClose={closeDetails}
        onMaskClick={closeDetails}
        bodyClassName={popupStyles.bottomSheetBody}
        showCloseButton
        destroyOnClose
      >
        <div
          className={flowRecordStyles.flowRecordDetailPopup}
          role="dialog"
          aria-modal="true"
          aria-label="流水详情"
        >
          <h2 className={popupStyles.popupTitle}>流水详情</h2>
          {details}
          <div className={flowRecordStyles.flowRecordDetailActions}>
            <Button size="middle" fill="none" block onClick={closeDetails}>
              <CloseOutline aria-hidden="true" />
              关闭
            </Button>
            {reversible && (
              <Button
                size="middle"
                block
                color="danger"
                onClick={() => {
                  closeDetails();
                  onReverse();
                }}
              >
                <UndoOutline aria-hidden="true" />
                撤销记录
              </Button>
            )}
          </div>
        </div>
      </Popup>
    </>
  );
}
