import { InfiniteScroll } from 'antd-mobile';
import {
  billsControllerStatements,
  getBillsControllerStatementsQueryKey,
} from '@rental-hub/api-client';
import AsyncContent from '../../../../components/AsyncContent/AsyncContent';
import useCardList from '../../../../hooks/useCardList';
import LeaseStatementCard from './LeaseStatementCard';
import layoutStyles from '../../../../styles/layout.module.css';

/** 按出账单据分页，同月多次出账各自保留完整费用明细。 */
export default function LeaseStatements({ leaseId }: { leaseId: string }) {
  const query = useCardList(
    billsControllerStatements,
    getBillsControllerStatementsQueryKey,
    { leaseId, pageSize: 20 },
  );
  const statements = query.data?.data.items ?? [];
  return (
    <>
      <AsyncContent
        loading={query.isLoading}
        error={query.isFetchNextPageError ? null : query.error}
        empty={!statements.length}
        emptyDescription="该租约暂无账单"
        onRetry={() => void query.refetch()}
      >
        <div className={layoutStyles.listContent}>
          {statements.map((statement) => (
            <LeaseStatementCard key={statement.id} statement={statement} />
          ))}
        </div>
      </AsyncContent>
      {!!statements.length && (
        <InfiniteScroll
          key={query.listKey}
          hasMore={query.hasNextPage}
          loadMore={query.loadMore}
        />
      )}
    </>
  );
}
