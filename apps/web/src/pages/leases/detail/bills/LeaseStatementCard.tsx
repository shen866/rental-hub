import { Card, Tag } from 'antd-mobile';
import { RightOutline } from 'antd-mobile-icons';
import { Link } from 'react-router-dom';
import { billName, type BillStatementDto } from '@rental-hub/api-client';
import { useAuth } from '../../../../auth/AuthContext';
import {
  formatDate,
  formatDateTime,
  formatMoney,
} from '../../../../lib/format';
import { hasPermission } from '../../../../lib/permissions';
import cardStyles from '../../../../styles/card.module.css';
import ShareBillButton from '../../../bills/ShareBillButton';
import StatementCollectButton from '../../../bills/StatementCollectButton';
import {
  statementStatus,
  statementStatusColor,
} from '../../../bills/statement-status';
import styles from './LeaseStatementCard.module.css';

/** 按出账单据核对原始费用、已收和当前余额，支持打开对应费用追查记录。 */
export default function LeaseStatementCard({
  statement,
}: {
  statement: BillStatementDto;
}) {
  const { user } = useAuth();
  const canCollect = hasPermission(user, 'payment:collect');
  const status = statementStatus(statement);
  const showCollectionAmounts = status !== '已结清';
  const detailPath = `/bills/${statement.id}`;

  return (
    <Card className={`${cardStyles.card} ${cardStyles.linkedCard}`}>
      <header className={styles.header}>
        <h3>
          <Link
            className={cardStyles.stretchedLink}
            to={detailPath}
            aria-label={`查看账单 ${statement.ref} 明细`}
          >
            {formatDateTime(statement.issuedAt)} 出账
          </Link>
        </h3>
        <div className={cardStyles.headerAside}>
          <Tag fill="outline" color={statementStatusColor(status)}>
            {status}
          </Tag>
          <RightOutline aria-hidden="true" className={cardStyles.detailArrow} />
        </div>
      </header>
      <div className={styles.meta}>
        <span>
          账单号 <b>{statement.ref}</b>
        </span>
        <span>应收截止日 {formatDate(statement.dueDate)}</span>
      </div>
      <ul className={styles.fees}>
        {statement.fees.map((fee) => (
          <li key={fee.id}>
            <Link to={`${detailPath}?fee=${fee.id}`}>
              <span className={styles.feeName}>{billName(fee)}</span>
              <small>
                {formatDate(fee.periodStart)} 至 {formatDate(fee.periodEnd)}
              </small>
              <span>{formatMoney(fee.issuedAmount)}</span>
            </Link>
          </li>
        ))}
      </ul>
      <dl className={styles.amounts}>
        <div>
          <dt>票面合计</dt>
          <dd>{formatMoney(statement.totalAmount)}</dd>
        </div>
        {showCollectionAmounts && (
          <div>
            <dt>已收</dt>
            <dd>{formatMoney(statement.paidAmount)}</dd>
          </div>
        )}
        {statement.offsetAmount !== 0 && (
          <div>
            <dt>减免 / 抵扣</dt>
            <dd>{formatMoney(statement.offsetAmount)}</dd>
          </div>
        )}
        {showCollectionAmounts && (
          <div>
            <dt>待收</dt>
            <dd>{formatMoney(statement.collectibleAmount)}</dd>
          </div>
        )}
        {statement.refundAmount > 0 && (
          <div>
            <dt>待退</dt>
            <dd>{formatMoney(statement.refundAmount)}</dd>
          </div>
        )}
      </dl>
      {canCollect && (
        <footer className={styles.actions}>
          <ShareBillButton statement={statement} />
          {statement.collectibleAmount > 0 && (
            <StatementCollectButton statement={statement} fill="outline" />
          )}
        </footer>
      )}
    </Card>
  );
}
