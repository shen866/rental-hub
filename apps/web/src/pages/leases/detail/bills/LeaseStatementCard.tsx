import { Tag } from 'antd-mobile';
import { RightOutline } from 'antd-mobile-icons';
import { billName, type BillStatementDto } from '@rental-hub/api-client';
import ActionCard from '../../../../components/ActionCard';
import {
  formatDate,
  formatDateTime,
  formatMoney,
} from '../../../../lib/format';
import ShareBillPopup from '../../../bills/ShareBillPopup';
import useStatementCardActions from '../../../bills/useStatementCardActions';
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
  const { actions, onView, sharing, closeShare, openFee } =
    useStatementCardActions(statement);
  const status = statementStatus(statement);
  const showCollectionAmounts = status !== '已结清';

  return (
    <>
      <ActionCard
        onView={onView}
        actions={[
          ...actions,
          ...statement.fees.map((fee) => ({
            key: fee.id,
            text: `查看${billName(fee)}明细`,
            description: `${formatDate(fee.periodStart)} 至 ${formatDate(fee.periodEnd)}`,
            onClick: () => {
              openFee(fee.id);
            },
          })),
        ]}
        aria-label={`账单 ${statement.ref} 的操作`}
        className="card-frame relative isolate"
      >
        <header
          className="flex items-baseline flex-wrap gap-y-1 gap-x-4 tabular-nums [overflow-wrap:anywhere] justify-between
        [&_h3]:m-0 [&_h3]:text-ui-section"
        >
          <h3>{formatDateTime(statement.issuedAt)} 出账</h3>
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
        [border-block:1px_solid_var(--line)] [&_li]:flex [&_li]:items-baseline
        [&_li]:gap-2 [&_li]:py-1 [&_li]:text-ink [&_li]:whitespace-nowrap [&_li]:tabular-nums
        [&_small]:overflow-hidden [&_small]:text-ellipsis [&_small]:shrink-0 [&_a>:last-child]:ms-auto"
        >
          {statement.fees.map((fee) => (
            <li key={fee.id}>
              <span className="overflow-hidden text-ellipsis">
                {billName(fee)}
              </span>
              <small>
                {formatDate(fee.periodStart)} 至 {formatDate(fee.periodEnd)}
              </small>
              <span>{formatMoney(fee.issuedAmount)}</span>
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
              <dd className="text-income">
                {formatMoney(statement.paidAmount)}
              </dd>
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
              <dd className="text-income">
                {formatMoney(statement.collectibleAmount)}
              </dd>
            </div>
          )}
          {statement.refundAmount > 0 && (
            <div>
              <dt>待退</dt>
              <dd className="text-expense">
                {formatMoney(statement.refundAmount)}
              </dd>
            </div>
          )}
        </dl>
      </ActionCard>
      <ShareBillPopup
        statement={statement}
        visible={sharing}
        onClose={closeShare}
      />
    </>
  );
}
