import { useParams } from 'react-router-dom';
import dayjs from 'dayjs';
import { RightOutline, UndoOutline } from 'antd-mobile-icons';
import { Button, Tag, SwipeAction } from 'antd-mobile';
import { useState } from 'react';
import {
  expenseName,
  receiptLabels,
  type Disbursement,
  type Payment,
} from '@rental-hub/api-client';
import ActionCard from '../../components/ActionCard';
import { mobileStatusColor } from '../../lib/status-color';
import RecordDetailOverlay from '../../components/RecordDetailOverlay';
import { formatDateTime, formatMoney } from '../../lib/format';
import { paymentMethodLabels } from '../../lib/labels';
import DescriptionList from '../../components/DescriptionList/DescriptionList';

/** 展示流水金额和状态，点按查看详情，移动端左滑可撤销。 */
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
  const { scopeId } = useParams();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const isPayment = 'lease' in item;
  const receipt = isPayment ? receiptLabels(item) : null;
  const location = isPayment
    ? [!scopeId && item.lease.room?.apartment?.name, item.lease.room?.roomNo]
        .filter(Boolean)
        .join(' ')
    : '';
  const tenant = isPayment ? item.lease.tenant?.name : undefined;
  const subject = isPayment
    ? [location, tenant].filter(Boolean).join(' · ')
    : [
        scopeId
          ? (item.expense.payee ?? item.expense.masterLease?.landlord?.name)
          : (item.expense.apartment?.name ??
            item.expense.masterLease?.apartment?.name ??
            item.expense.payee ??
            '公寓'),
        expenseName(item.expense),
      ]
        .filter(Boolean)
        .join(' · ');
  const isIncome = isPayment ? item.amount >= 0 : item.amount < 0;
  const direction = isIncome ? '收款' : '付款';
  const method = paymentMethodLabels[item.method] ?? item.method;
  const amount = formatMoney(item.amount);
  const amountClassName = `shrink-0 text-ui-body font-semibold whitespace-nowrap ${isIncome ? 'text-income' : 'text-expense'}`;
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
  const directionTag = (
    <Tag
      className="status-tag"
      color={isIncome ? 'var(--income)' : 'var(--expense)'}
      fill="outline"
    >
      {direction}
    </Tag>
  );
  const details = (
    <>
      <div
        className="flex flex-wrap items-center gap-3 mb-5 max-lg:flex-col-reverse max-lg:items-center max-lg:gap-2
        max-lg:p-4 max-lg:bg-page max-lg:rounded-ui-card"
      >
        <strong
          className={`${amountClassName} text-ui-metric leading-ui-display`}
        >
          {amount}
        </strong>
        <div className="flex flex-wrap gap-1">
          {directionTag}
          {status && (
            <Tag
              className="status-tag"
              color={mobileStatusColor('REVERSED')}
              fill="outline"
            >
              {status}
            </Tag>
          )}
        </div>
      </div>
      <DescriptionList
        className="grid-cols-1 gap-3 max-lg:gap-0 max-lg:[&>div]:grid
          max-lg:[&>div]:grid-cols-[minmax(5em,auto)_minmax(0,1fr)] max-lg:[&>div]:gap-3 max-lg:[&>div]:py-2
          max-lg:[&>div]:px-0 max-lg:[&>div]:[border-bottom:1px_solid_var(--line)] max-lg:[&_dd]:text-end"
        items={detailItems}
      />
    </>
  );
  const closeDetails = () => setDetailsOpen(false);

  return (
    <>
      {desktop ? (
        <tr className="relative">
          <td>
            {directionTag}
            {status && <small>{status}</small>}
          </td>
          <td>
            <button
              type="button"
              className="border-0 bg-transparent p-0 text-left text-inherit [font:inherit] cursor-pointer after:absolute after:inset-0"
              aria-label={`查看流水详情 ${subject} ${amount}`}
              aria-haspopup="dialog"
              onClick={() => setDetailsOpen(true)}
            >
              <strong>{subject || receipt?.name || '—'}</strong>
            </button>
            {receipt && <small>{receipt.source}</small>}
          </td>
          <td>
            <time dateTime={item.paidAt}>{formatDateTime(item.paidAt)}</time>
          </td>
          <td className={amountClassName}>{amount}</td>
        </tr>
      ) : (
        <div
          className="continuous-list-row bg-surface overflow-hidden
            [.scope-flow-record-day-heading+&]:[border-start-start-radius:var(--radius-card)]
            [.scope-flow-record-day-heading+&]:[border-start-end-radius:var(--radius-card)]
            [&:has(+.scope-flow-record-day-heading)]:[border-end-start-radius:var(--radius-card)]
            [&:has(+.scope-flow-record-day-heading)]:[border-end-end-radius:var(--radius-card)]
            last:[border-end-start-radius:var(--radius-card)] last:[border-end-end-radius:var(--radius-card)]"
        >
          <SwipeAction
            rightActions={
              reversible
                ? [
                    {
                      key: 'reverse',
                      text: '撤销记录',
                      color: 'danger',
                      onClick: onReverse,
                    },
                  ]
                : undefined
            }
          >
            <ActionCard
              className="[--adm-card-padding-inline:0]"
              bodyClassName="continuous-list-padded grid gap-1"
              aria-label={`查看流水详情 ${direction} ${amount} ${subject} ${status ?? ''}`}
              aria-haspopup="dialog"
              onView={() => setDetailsOpen(true)}
            >
              <span className="flex items-center flex-wrap gap-1 [&_strong]:text-ui-title [&_strong]:ms-auto">
                {directionTag}
                {status && (
                  <Tag
                    className="status-tag"
                    fill="outline"
                    color={mobileStatusColor('REVERSED')}
                  >
                    {status}
                  </Tag>
                )}
                <strong className={amountClassName}>{amount}</strong>
              </span>
              <span className="text-ui-body font-semibold [overflow-wrap:anywhere]">
                {subject || receipt?.name || '—'}
              </span>
              <span className="flex items-baseline gap-2 text-ui-meta text-muted [&_svg]:self-center [&_svg]:ms-auto [&_svg]:flex-none">
                <time dateTime={item.paidAt}>
                  {dayjs(item.paidAt).format('HH:mm')}
                </time>
                <span>
                  {[method, receipt?.source].filter(Boolean).join(' · ')}
                </span>
                <RightOutline aria-hidden="true" />
              </span>
            </ActionCard>
          </SwipeAction>
        </div>
      )}
      <RecordDetailOverlay
        compact
        visible={detailsOpen}
        label="流水详情"
        onClose={closeDetails}
        action={
          reversible && (
            <Button
              size="middle"
              color="danger"
              onClick={() => {
                closeDetails();
                onReverse();
              }}
            >
              <UndoOutline aria-hidden="true" />
              撤销记录
            </Button>
          )
        }
      >
        {details}
      </RecordDetailOverlay>
    </>
  );
}
