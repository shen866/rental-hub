import { useParams } from 'react-router-dom';
import { Button, Tag } from 'antd-mobile';
import { BillOutline, RightOutline } from 'antd-mobile-icons';
import { billName, type BillStatementDto } from '@rental-hub/api-client';
import ActionCard from '../../components/ActionCard';
import { formatDate, formatMoney } from '../../lib/format';
import ShareBillPopup from './ShareBillPopup';
import useStatementCardActions from './useStatementCardActions';
import { statementStatus, statementStatusColor } from './statement-status';

/** 按房间标识账单，展示租客、当前余额及可用操作。 */
export default function BillStatementCard({
  statement,
}: {
  statement: BillStatementDto;
}) {
  const { actions, onView, sharing, closeShare } =
    useStatementCardActions(statement);
  const { scopeId } = useParams();
  const lease = statement.fees[0]?.lease;
  const status = statementStatus(statement);
  const tenant = lease?.tenant?.name;
  const room =
    [!scopeId && lease?.room?.apartment?.name, lease?.room?.roomNo]
      .filter(Boolean)
      .join(' · ') || '房间信息缺失';
  return (
    <>
      <article className="min-w-0 card-frame bg-surface flex flex-col">
        <ActionCard
          onView={onView}
          actions={scopeId ? undefined : actions}
          aria-label={
            scopeId
              ? `查看 ${room} 账单 ${statement.ref} 详情`
              : `${room} 账单 ${statement.ref} 的操作`
          }
          className="self-stretch min-w-0 [overflow-wrap:anywhere] relative isolate"
        >
          <header className="mb-3 flex items-center gap-3 [border-bottom:1px_dashed_var(--line)] pb-3 max-lg:mb-2 max-lg:pb-2">
            <span
              className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-surface-info text-xl text-primary"
              aria-hidden="true"
            >
              <BillOutline />
            </span>
            <div className="min-w-0 flex-1">
              <strong className="block text-base tabular-nums">
                {room}
                {scopeId && tenant ? ' · ' + tenant : ''}
              </strong>
              <div className="flex flex-wrap gap-x-3 text-xs text-muted">
                {!scopeId && tenant && (
                  <span className="truncate">租客 {tenant}</span>
                )}
                <span className="tabular-nums">账单号 {statement.ref}</span>
              </div>
            </div>
            <Tag
              className="shrink-0 status-tag"
              fill="outline"
              color={statementStatusColor(status)}
            >
              {status}
            </Tag>
            <RightOutline
              aria-hidden="true"
              className="flex-none text-muted pointer-events-none"
            />
          </header>
          <dl
            className="record-amounts [&_dt]:mb-0.5 [&_dt]:text-ui-meta [&_dt]:leading-tight [&_dt]:text-muted
            [&_dd]:m-0 [&_dd]:text-xl [&_dd]:leading-tight [&_dd]:font-semibold [&_dd]:tabular-nums"
          >
            <div>
              <dt>账单总金额</dt>
              <dd className="text-ink">{formatMoney(statement.totalAmount)}</dd>
            </div>
            <div className="text-right">
              <dt>待收金额</dt>
              <dd className="text-income">
                {formatMoney(statement.collectibleAmount)}
              </dd>
            </div>
          </dl>
          <footer className="mt-2 flex flex-wrap items-end gap-x-3 gap-y-2 pt-1.5 [border-top:1px_solid_var(--line)]">
            <div className="flex min-w-0 flex-wrap gap-1">
              {statement.fees.slice(0, 3).map((fee) => (
                <Tag key={fee.id} fill="outline">
                  {billName(fee)}
                </Tag>
              ))}
              {statement.fees.length > 3 && (
                <Tag fill="outline">+{statement.fees.length - 3}</Tag>
              )}
            </div>
            <dl className="m-0 ml-auto flex gap-1 whitespace-nowrap text-xs text-muted">
              <dt>应收截止日</dt>
              <dd className="m-0 tabular-nums">
                {formatDate(statement.dueDate).slice(5).replace('-', ' 月 ')} 日
              </dd>
            </dl>
          </footer>
        </ActionCard>
        {scopeId && !!actions.length && (
          <div className="mx-3 flex gap-2 flex-wrap justify-end py-2 border-0 border-t border-solid border-line">
            {actions.map((action) => (
              <Button
                key={action.key}
                onClick={action.onClick}
                color={action.key === 'share' ? 'default' : 'primary'}
                size="small"
              >
                {action.text}
              </Button>
            ))}
          </div>
        )}
      </article>
      <ShareBillPopup
        statement={statement}
        visible={sharing}
        onClose={closeShare}
      />
    </>
  );
}
