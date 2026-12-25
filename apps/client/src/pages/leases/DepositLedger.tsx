import { useState } from 'react';
import { useScope } from '../../auth/useScope';
import { Notice } from '../../components/business';
import { Empty, ListRow, Note } from '../../components/ui';
import { drawerBodyPadding } from '../../components/ui/styles';
import { money } from '../../lib/money';
import { DepositFilters } from './DepositFilters';
import { type LeaseSelection } from './LeaseDetails';
import { useLeaseRows } from './useLeaseRows';

export const filters = {
  DEPOSITS: '全部状态',
  HELD: '持有中',
  UNCHARGED: '未收取',
  RETURNED: '已退还或抵扣',
};

export type Select = (row: LeaseSelection) => void;

export type LedgerPanel = 'extraBonds' | 'bondLog';

/** 房租押金按租约统计，钥匙独立按交付批次管理。 */
export function DepositLedger({
  view,
  change,
  select,
  open,
}: {
  view: keyof typeof filters;
  change: (key: keyof typeof filters) => void;
  select: Select;
  open: (panel: LedgerPanel) => void;
}) {
  const [keyword, search] = useState('');
  const { label } = useScope();
  const query = useLeaseRows(view, keyword);
  const first = query.data?.pages[0];
  const rows = query.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <div className={drawerBodyPadding}>
      <Note>
        持有押金 {first ? money(first.roomTotal ?? 0) : '—'} · 不计入经营收入
      </Note>
      <ListRow
        title="房东与钥匙押金"
        tail={first ? '钥匙 ' + money(first.keyTotal ?? 0) : undefined}
        onClick={() => open('extraBonds')}
      />
      <ListRow title="押金变动记录" onClick={() => open('bondLog')} />
      <DepositFilters
        query={keyword}
        search={search}
        value={view}
        options={Object.entries(filters).map(([value, label]) => ({
          value,
          label,
        }))}
        change={(key) => change(key as keyof typeof filters)}
      />
      {(query.error || first?.partial) && (
        <Notice
          error={query.error}
          message="押金加载不完整"
          busy={query.isFetching}
          retry={() => void query.refetch()}
        />
      )}
      {rows.map((r) => (
        <ListRow
          key={r.apartmentId + r.id}
          title={[
            label(r.apartmentId, r.apartmentName),
            r.roomNo,
            r.tenantName,
          ].join(' · ')}
          description={
            r.roomBalance ? '持有中' : r.received ? '已退还或抵扣' : '未收取'
          }
          tail={money(r.roomBalance ?? 0)}
          onClick={() => select(r)}
        />
      ))}
      {first && !rows.length && <Empty>没有符合条件的押金记录</Empty>}
      {query.hasNextPage && (
        <ListRow title="加载更多" onClick={() => void query.fetchNextPage()} />
      )}
    </div>
  );
}
