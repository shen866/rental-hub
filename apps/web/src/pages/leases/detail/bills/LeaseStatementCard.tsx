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

import ShareBillButton from '../../../bills/ShareBillButton';
import StatementCollectButton from '../../../bills/StatementCollectButton';
import {
  statementStatus,
  statementStatusColor,
} from '../../../bills/statement-status';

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
    <Card className="card-frame border border-solid border-line rounded-ui-card shadow-ui-card relative isolate">
      <header
        className="flex items-baseline flex-wrap gap-y-1 gap-x-4 tabular-nums [overflow-wrap:anywhere] justify-between
        [&_h3]:m-0 [&_h3]:text-ui-section"
      >
        <h3>
          <Link
            className="[--keyboard-focus-outline:none] text-inherit no-underline [&::after]:content-['']
              [&::after]:absolute [&::after]:inset-0 [&::after]:rounded-ui-card
              [&:focus-visible::after]:[outline:2px_solid_var(--field-focus)]
              [&:focus-visible::after]:[outline-offset:2px] [&:hover]:text-brand-ink"
            to={detailPath}
            aria-label={`查看账单 ${statement.ref} 明细`}
          >
            {formatDateTime(statement.issuedAt)} 出账
          </Link>
        </h3>
        <div className="flex flex-none items-center gap-1 text-muted">
          <Tag fill="outline" color={statementStatusColor(status)}>
            {status}
          </Tag>
          <RightOutline
            aria-hidden="true"
            className="flex-none text-muted pointer-events-none"
          />
        </div>
      </header>
      <div className="flex items-baseline flex-wrap gap-y-1 gap-x-4 tabular-nums [overflow-wrap:anywhere] text-ui-meta text-muted mt-1">
        <span>
          账单号 <b>{statement.ref}</b>
        </span>
        <span>应收截止日 {formatDate(statement.dueDate)}</span>
      </div>
      <ul
        className="[&_small]:text-ui-meta [&_small]:text-muted [list-style:none] my-3 mx-0 py-1 px-0
        [border-block:1px_solid_var(--line)] [&_a]:relative [&_a]:z-1 [&_a]:flex [&_a]:items-baseline
        [&_a]:gap-2 [&_a]:py-1 [&_a]:text-ink [&_a]:no-underline [&_a]:whitespace-nowrap [&_a]:tabular-nums
        [&_small]:overflow-hidden [&_small]:text-ellipsis [&_small]:shrink-0 [&_a>:last-child]:ms-auto"
      >
        {statement.fees.map((fee) => (
          <li key={fee.id}>
            <Link to={`${detailPath}?fee=${fee.id}`}>
              <span className="overflow-hidden text-ellipsis">
                {billName(fee)}
              </span>
              <small>
                {formatDate(fee.periodStart)} 至 {formatDate(fee.periodEnd)}
              </small>
              <span>{formatMoney(fee.issuedAmount)}</span>
            </Link>
          </li>
        ))}
      </ul>
      <dl
        className="flex items-baseline flex-wrap gap-y-1 gap-x-4 tabular-nums [overflow-wrap:anywhere] [&_dt]:text-ui-meta
        [&_dt]:text-muted m-0 [&_dd]:[margin:var(--space-2)_0_0] [&_dd]:font-semibold"
      >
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
        <footer
          className="[&>button]:relative [&>button]:z-1 [&>button]:my-2 [&>button::after]:content-['']
          [&>button::after]:absolute [&>button::after]:inset-x-0 [&>button::after]:top-[50%]
          [&>button::after]:[transform:translateY(-50%)] [&>button::after]:h-[max(100%,44px)] flex flex-wrap
          items-center justify-end gap-2 mt-4 pt-3 [border-top:1px_solid_var(--line)]"
        >
          <ShareBillButton statement={statement} />
          {statement.collectibleAmount > 0 && (
            <StatementCollectButton statement={statement} fill="outline" />
          )}
        </footer>
      )}
    </Card>
  );
}
