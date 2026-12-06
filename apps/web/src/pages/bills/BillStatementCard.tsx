import { Tag } from 'antd-mobile';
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
  const lease = statement.fees[0]?.lease;
  const status = statementStatus(statement);
  const tenant = lease?.tenant?.name;
  const room =
    [lease?.room?.apartment?.name, lease?.room?.roomNo]
      .filter(Boolean)
      .join(' · ') || '房间信息缺失';
  return (
    <>
      <ActionCard
        onView={onView}
        actions={actions}
        aria-label={`${room} 账单 ${statement.ref} 的操作`}
        className="self-stretch min-w-0 [overflow-wrap:anywhere] card-frame relative isolate"
      >
        <header className="mb-3 flex items-center gap-3 [border-bottom:1px_dashed_var(--line)] pb-3 max-lg:mb-2 max-lg:pb-2">
          <span
            className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-surface-info text-xl text-primary"
            aria-hidden="true"
          >
            <BillOutline />
          </span>
          <div className="min-w-0 flex-1">
            <strong className="block text-base tabular-nums">{room}</strong>
            <div className="flex flex-wrap gap-x-3 text-xs text-muted">
              {tenant && <span className="truncate">租客 {tenant}</span>}
              <span className="tabular-nums">账单号 {statement.ref}</span>
            </div>
          </div>
          <Tag
            className="shrink-0"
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
          className="m-0 grid grid-cols-2 gap-x-3 [&_dt]:mb-0.5 [&_dt]:text-[11px] [&_dt]:leading-tight [&_dt]:font-light [&_dt]:text-muted
            [&_dd]:m-0 [&_dd]:text-xl [&_dd]:leading-tight [&_dd]:font-semibold [&_dd]:tabular-nums"
        >
          <div>
            <dt>账单总金额</dt>
            <dd className="text-[color:color-mix(in_srgb,var(--brand-ink)_80%,black)]">
              {formatMoney(statement.totalAmount)}
            </dd>
          </div>
          <div className="text-right">
            <dt>待收金额</dt>
            <dd className="text-primary">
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
      <ShareBillPopup
        statement={statement}
        visible={sharing}
        onClose={closeShare}
      />
    </>
  );
}
