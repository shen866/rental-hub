import { Card, Tag } from 'antd-mobile';
import { Link } from 'react-router-dom';
import { billName, type BillStatementDto } from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import { formatDate, formatMoney } from '../../lib/format';
import StatementCollectButton from './StatementCollectButton';
import ShareBillButton from './ShareBillButton';
import { RightOutline } from 'antd-mobile-icons';
import { statementStatus, statementStatusColor } from './statement-status';
import layoutStyles from '../../styles/layout.module.css';
import feeStyles from './BillStatementCard.module.css';

/** 按租客和房间展示当前待收余额及收款入口。 */
export default function BillStatementCard({
  statement,
}: {
  statement: BillStatementDto;
}) {
  const { user } = useAuth();
  const canCollect = hasPermission(user, 'payment:collect');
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
    <Card className={feeStyles.summaryCard}>
      <header className={feeStyles.header}>
        <span className={feeStyles.avatar} aria-hidden="true">
          {tenant.slice(0, 1)}
        </span>
        <div className={feeStyles.identity}>
          <div>
            <strong>{tenant}</strong>{' '}
            <Tag fill="outline" color={statementStatusColor(status)}>
              {status}
            </Tag>
          </div>
          <span>{room}</span>
        </div>
        <Link
          className={feeStyles.open}
          aria-label={`查看账单 ${statement.ref} 明细`}
          to={`/bills/${statement.id}`}
        >
          <RightOutline />
        </Link>
      </header>
      <dl className={feeStyles.meta}>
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
      <div className={feeStyles.balance}>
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
        <strong className={isSettled ? feeStyles.settledAmount : undefined}>
          {formatMoney(balance.amount)}
        </strong>
      </div>
      <div className={feeStyles.actions}>
        <div className={feeStyles.chips}>
          {statement.fees.slice(0, 3).map((fee) => (
            <Tag key={fee.id} fill="outline">
              {billName(fee)}
            </Tag>
          ))}
          {statement.fees.length > 3 && (
            <Tag fill="outline">+{statement.fees.length - 3}</Tag>
          )}
        </div>
        {canCollect && <ShareBillButton statement={statement} />}
        {canCollect && statement.collectibleAmount > 0 ? (
          <StatementCollectButton statement={statement} />
        ) : (
          <Link
            className={layoutStyles.detailLink}
            to={`/bills/${statement.id}`}
          >
            查看详情
          </Link>
        )}
      </div>
    </Card>
  );
}
