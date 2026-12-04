import { Tag } from 'antd-mobile';
import { RightOutline } from 'antd-mobile-icons';
import { billName, type BillStatementDto } from '@rental-hub/api-client';
import ActionCard from '../../components/ActionCard';
import { formatDate, formatMoney } from '../../lib/format';
import ShareBillPopup from './ShareBillPopup';
import useStatementCardActions from './useStatementCardActions';
import { statementStatus, statementStatusColor } from './statement-status';

/** 按租客和房间展示当前待收余额及收款入口。 */
export default function BillStatementCard({
  statement,
}: {
  statement: BillStatementDto;
}) {
  const { actions, onView, sharing, closeShare } =
    useStatementCardActions(statement);
  const lease = statement.fees[0]?.lease;
  const status = statementStatus(statement);
  const tenant = lease?.tenant?.name || '租客';
  const room = [lease?.room?.apartment?.name, lease?.room?.roomNo]
    .filter(Boolean)
    .join(' · ');
  const isSettled = status === '已结清';
  const showRefund =
    statement.collectibleAmount === 0 && statement.refundAmount > 0;
  const balance = isSettled
    ? { label: '实际收款', amount: statement.paidAmount }
    : showRefund
      ? { label: '待退金额', amount: statement.refundAmount }
      : { label: '当前待收', amount: statement.collectibleAmount };
  return (
    <>
      <ActionCard
        onView={onView}
        actions={actions}
        aria-label={`账单 ${statement.ref} 的操作`}
        className="self-stretch min-w-0 [overflow-wrap:anywhere] card-frame border border-solid border-line rounded-ui-card
      shadow-ui-card relative isolate"
      >
        <header className="flex items-center gap-3">
          <span
            className="w-10 h-10 rounded-[12px] grid place-items-center bg-surface-warning text-status-warning font-bold"
            aria-hidden="true"
          >
            {tenant.slice(0, 1)}
          </span>
          <div className="flex-1 min-w-0 [&_strong]:text-[16px] [&_strong]:mr-1 [&>span]:text-muted [&>span]:text-[12px]">
            <div>
              <strong>{tenant}</strong>{' '}
              <Tag fill="outline" color={statementStatusColor(status)}>
                {status}
              </Tag>
            </div>
            <span>{room}</span>
          </div>
          <RightOutline
            aria-hidden="true"
            className="flex-none text-muted pointer-events-none"
          />
        </header>
        <dl
          className="[&_dt]:text-muted [&_dt]:text-[12px] grid grid-cols-[1.2fr_1fr] gap-3 my-3 mx-0 pt-3
        [border-top:1px_dashed_var(--line)] [&_dd]:[margin:3px_0_0] [&_dd]:[font-weight:550] [&_dd]:tabular-nums
        [&>div:nth-child(2)]:text-right max-lg:mbs-2 max-lg:mbe-1 max-lg:pt-2"
        >
          <div>
            <dt>账单号</dt>
            <dd>{statement.ref}</dd>
          </div>
          <div>
            <dt>应收截止日</dt>
            <dd>
              {formatDate(statement.dueDate).slice(5).replace('-', ' 月 ')} 日
            </dd>
          </div>
        </dl>
        <div
          className="scope-bill-statement-card-balance flex items-center gap-3 [&_small]:text-muted [&_small]:text-[12px]
        justify-between py-1 px-0 [&_small]:block [&_small]:mt-0.5 [&_strong]:text-[1.25rem]
        [&_strong]:tabular-nums [&_strong]:[letter-spacing:-0.03em] [&_strong]:text-primary max-lg:py-0"
        >
          <div>
            {balance.label}
            <small>
              {isSettled
                ? `账单金额 ${formatMoney(statement.totalAmount)}`
                : `已收 ${formatMoney(statement.paidAmount)}`}
              {!showRefund &&
                statement.refundAmount > 0 &&
                ` · 待退 ${formatMoney(statement.refundAmount)}`}
            </small>
          </div>
          <strong
            className={
              isSettled
                ? '[.scope-bill-statement-card-balance_&]:text-status-success'
                : undefined
            }
          >
            {formatMoney(balance.amount)}
          </strong>
        </div>
        <div className="mt-3 pt-2.5 [border-top:1px_solid_var(--line)]">
          <div className="flex gap-1 flex-wrap [flex:1_1_100px]">
            {statement.fees.slice(0, 3).map((fee) => (
              <Tag key={fee.id} fill="outline">
                {billName(fee)}
              </Tag>
            ))}
            {statement.fees.length > 3 && (
              <Tag fill="outline">+{statement.fees.length - 3}</Tag>
            )}
          </div>
        </div>
      </ActionCard>
      <ShareBillPopup
        statement={statement}
        visible={sharing}
        onClose={closeShare}
      />
    </>
  );
}
