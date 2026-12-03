import { Card, Tag } from 'antd-mobile';
import { Link } from 'react-router-dom';
import { billName, type BillStatementDto } from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import { formatDate, formatMoney } from '../../lib/format';
import StatementCollectButton from './StatementCollectButton';
import ShareBillButton from './ShareBillButton';
import { RightOutline } from 'antd-mobile-icons';
import { statementStatus } from './statement-status';
import layoutStyles from '../../styles/layout.module.css';
import feeStyles from './BillStatementCard.module.css';

/** 展示一次出账的金额、明细和当前收退情况。 */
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
  const refund = statement.refundAmount > 0;
  const tone =
    status === '已结清'
      ? 'success'
      : refund
        ? 'warning'
        : statement.collectibleAmount > 0
          ? 'primary'
          : 'default';
  return (
    <Card className={feeStyles.summaryCard}>
      <header className={feeStyles.header}>
        <span className={feeStyles.avatar} aria-hidden="true">
          {tenant.slice(0, 1)}
        </span>
        <div className={feeStyles.identity}>
          <div>
            <strong>{tenant}</strong>{' '}
            <Tag fill="outline" color={tone}>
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
          {refund ? '待退金额' : '当前待收'}
          <small>
            已收 {formatMoney(statement.paidAmount)}
            {refund &&
              statement.collectibleAmount > 0 &&
              ` · 待收 ${formatMoney(statement.collectibleAmount)}`}
          </small>
        </div>
        <strong>
          {formatMoney(
            refund ? statement.refundAmount : statement.collectibleAmount,
          )}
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
