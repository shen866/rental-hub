import { SummaryPanel, ActionGrid, type Action } from '../ui/SummaryPanel';
import type { ReactNode } from 'react';
import { Icon } from '../ui/Icon';
import { Button, IconButton, Info, Tag } from '../ui/Controls';

export function PortfolioSwitch({
  name,
  onClick,
  disabled,
}: {
  name: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="switch scope portfolioSwitch"
      disabled={disabled}
      aria-haspopup="dialog"
      onClick={onClick}
    >
      <Icon name="Layers" size={18} />
      <span>{name}</span>
      <Icon name="Switch" />
    </button>
  );
}
export function PortfolioOption({
  title,
  summary,
  names,
  active,
  onClick,
  all,
}: {
  title: string;
  summary: string;
  names?: string[];
  active: boolean;
  onClick: () => void;
  all?: boolean;
}) {
  return (
    <button
      type="button"
      className="card portfolioOption"
      aria-label={summary ? title + ' ' + summary : title}
      aria-pressed={active}
      onClick={onClick}
    >
      <span className="symbol">
        <Icon name={all ? 'Building' : 'Layers'} size={23} />
      </span>
      <span className="grow">
        <b>{title}</b>
        <small>{summary}</small>
        {names?.length ? (
          <small className="portfolioNames">{names.join('、')}</small>
        ) : null}
      </span>
      {active && (
        <span className="portfolioMark">
          <Icon name="Check" size={16} />
          当前
        </span>
      )}
    </button>
  );
}
type Apartment = {
  title: string;
  address?: string;
  status?: string;
  occupied?: number;
  total?: number;
  vacant?: number;
  preview?: ReactNode;
  onOpen: () => void;
  onRooms?: () => void;
};
/** 摘要和速览使用独立按钮，缺少授权的数字和矩阵均不展示。 */
export function ApartmentCard({
  title,
  address,
  status,
  total,
  vacant,
  occupied,
  preview,
  onOpen,
  onRooms,
}: Apartment) {
  return (
    <article className="building card">
      <div className="aptTop">
        <button type="button" className="aptInfo" onClick={onOpen}>
          <span className="title">
            <span className="bicon">
              <Icon name="Building" size={25} />
            </span>
            <span className="grow">
              <span className="flex">
                {title}
                {status && <Tag tone="occupied">{status}</Tag>}
              </span>
              {address && <span className="address">{address}</span>}
            </span>
          </span>
          {total !== undefined && vacant !== undefined && (
            <span className="stats">
              {total} 间<i />
              {occupied !== undefined && (
                <>
                  在租 {occupied}
                  <i />
                </>
              )}
              空置 {vacant}
            </span>
          )}
        </button>
        {onRooms && (
          <button
            type="button"
            className="preview previewRooms"
            aria-label={'查看' + title + '房间速览'}
            onClick={onRooms}
          >
            {preview ?? (
              <>
                <Icon name="Add" size={20} />
                房间
              </>
            )}
          </button>
        )}
      </div>
    </article>
  );
}
export function ApartmentSummary({
  place,
  total,
  vacant,
  floors,
}: {
  place: string;
  total: number;
  vacant: number;
  floors?: number;
}) {
  const percent = total
    ? (((total - vacant) / total) * 100).toFixed(1) + '%'
    : '—';
  return (
    <SummaryPanel className="aptSummary">
      <div className="place">
        <Icon name="Location" />
        {place}
      </div>
      <div className="between">
        <span>
          {floors !== undefined && floors + ' 个楼层 · '}共 {total} 间
        </span>
        <b>出租率 {percent}</b>
      </div>
      <div className="occupancy">
        <i style={{ width: total ? percent : 0 }} />
      </div>
      <div className="aptNumbers">
        {['总房间', '在租', '空置'].map((label, i) => (
          <div key={label}>
            <small>{label}</small>
            <strong>{[total, total - vacant, vacant][i]}</strong>
          </div>
        ))}
      </div>
    </SummaryPanel>
  );
}
export function BillCard({
  title,
  detail,
  amount,
  sent,
  paid,
  onSend,
  onCollect,
  onDetail,
  blocked,
}: {
  title: string;
  detail: string;
  amount: string;
  sent?: boolean;
  onDetail?: () => void;
  blocked?: boolean;
  paid: boolean;
  onSend?: () => void;
  onCollect?: () => void;
}) {
  return (
    <div className="billRows">
      <section className="card pad">
        <h3 className="billTitle">
          <span>{title}</span>
          {sent !== undefined && (
            <Tag tone={sent ? 'occupied' : 'neutral'}>
              {sent ? '已发送' : '未发送'}
            </Tag>
          )}
        </h3>
        <p className="muted">{detail}</p>
        <h2 className={paid ? 'billPaid' : 'billDue'}>{amount}</h2>
        <div className="actions invoiceFoot">
          {onDetail && (
            <IconButton
              label="账单明细"
              icon="Bill"
              variant="outlinedIcon"
              onClick={onDetail}
            />
          )}
          {onSend && (
            <IconButton
              label={sent ? '重发账单' : '发送账单'}
              variant="outlinedIcon"
              icon="Send"
              onClick={onSend}
            />
          )}
          {paid ? (
            <Tag tone="paid">已结清</Tag>
          ) : (
            onCollect && (
              <IconButton
                label="登记收款"
                disabled={blocked}
                variant="primary"
                icon="Charge"
                onClick={onCollect}
              />
            )
          )}
        </div>
      </section>
    </div>
  );
}
export function LeaseCard({
  title,
  person,
  term,
  rent,
  tag,
  accessibleName,
  onClick,
}: {
  title: string;
  person: string;
  term: string;
  rent?: string;
  accessibleName?: string;
  tag: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={accessibleName}
      className="card leaseCard"
      onClick={onClick}
    >
      <span className="leaseTitle">
        <b>{title}</b>
        {tag}
      </span>
      <span className="leasePerson">{person}</span>
      <small className="leaseTerm">{term}</small>
      {rent && (
        <span className="leasePrice">
          <b>{rent}</b>
          <small> / 月</small>
        </span>
      )}
      <span className="arrow">
        <Icon name="Right" size={15} />
      </span>
    </button>
  );
}
export function Review({
  title,
  amount,
  rows,
  message,
  blocked,
  action,
  onConfirm,
}: {
  title: string;
  amount: string;
  rows: readonly (readonly [string, string])[];
  message?: string;
  blocked?: boolean;
  action: string;
  onConfirm: () => void;
}) {
  return (
    <section className="card stack">
      <h3>{title}</h3>
      <h2>{amount}</h2>
      {rows.map(([key, value]) => (
        <Info key={key} label={key}>
          {value}
        </Info>
      ))}
      {message && <p role={blocked ? 'alert' : 'status'}>{message}</p>}
      <Button disabled={blocked} onClick={onConfirm}>
        {action}
      </Button>
    </section>
  );
}
export function QuickActions({ items }: { items: Action[] }) {
  return <ActionGrid quick items={items} />;
}
