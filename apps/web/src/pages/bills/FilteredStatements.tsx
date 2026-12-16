import { Button, InfiniteScroll, SearchBar } from 'antd-mobile';
import {
  billsControllerStatements,
  getBillsControllerStatementsQueryKey,
  type BillsControllerStatementsView,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import useCardList from '../../hooks/useCardList';
import BillStatementCard from './BillStatementCard';
import { statementViewLabels } from './statement-status';

/** 从公寓卡片或工作台进入时使用相同的整单筛选，跨月记录按页加载。 */
export default function FilteredStatements({
  view,
  month,
  apartmentId,
  search,
  setSearch,
  onClear,
}: {
  view: BillsControllerStatementsView;
  month?: string;
  apartmentId?: string;
  search: string;
  setSearch: (value: string) => void;
  onClear: () => void;
}) {
  const list = useCardList(
    billsControllerStatements,
    getBillsControllerStatementsQueryKey,
    {
      view,
      apartmentId,
      billingMonth: month,
      keyword: search.trim() || undefined,
      pageSize: 24,
    },
  );
  const rows = list.data?.data;
  return (
    <>
      <div className="card-frame bg-surface flex gap-2 items-center justify-between flex-wrap px-4 py-3">
        <div>
          <h2 className="section-heading">
            {month ?? '全部月份'} · {statementViewLabels[view]}
          </h2>
          <span className="supporting-text">
            {rows ? '共 ' + rows.total + ' 张账单' : '账单明细'}
          </span>
        </div>
        <Button size="small" color="primary" fill="none" onClick={onClear}>
          按月查看
        </Button>
      </div>
      <SearchBar
        className="list-search"
        placeholder="搜索账单号、租客或房间"
        maxLength={50}
        value={search}
        onChange={setSearch}
      />
      <AsyncContent
        loading={list.isLoading}
        error={list.error}
        onRetry={() => void list.refetch()}
        empty={!rows?.total}
        emptyDescription={
          search
            ? '没有找到匹配的账单'
            : '没有「' + statementViewLabels[view] + '」账单'
        }
        onClear={search ? () => setSearch('') : undefined}
      >
        <div className="card-grid">
          {rows?.items.map((statement) => (
            <BillStatementCard key={statement.id} statement={statement} />
          ))}
        </div>
        {list.hasNextPage && (
          <InfiniteScroll hasMore loadMore={list.loadMore} />
        )}
      </AsyncContent>
    </>
  );
}
