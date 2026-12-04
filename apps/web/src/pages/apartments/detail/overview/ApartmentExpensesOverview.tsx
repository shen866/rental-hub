import { Button, InfiniteScroll } from 'antd-mobile';
import { AddOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  expensesControllerList,
  getExpensesControllerListQueryKey,
  type Apartment,
} from '@rental-hub/api-client';
import usePopupTarget from '../../../../hooks/usePopupTarget';
import AsyncContent from '../../../../components/AsyncContent/AsyncContent';
import useCardList from '../../../../hooks/useCardList';
import { useAuth } from '../../../../auth/AuthContext';
import { hasPermission } from '../../../../lib/permissions';
import ExpenseDetailPopup from '../../../expenses/detail/ExpenseDetailPopup';
import ManualExpensePopup from '../../../expenses/ManualExpensePopup';
import ExpenseCard from '../../../expenses/ExpenseCard';
import apartmentStyles from './ApartmentExpensesOverview.module.css';
import layoutStyles from '../../../../styles/layout.module.css';

/** 展示当前公寓的费用记录并提供就地登记入口。 */
export default function ApartmentExpensesOverview({
  apartment,
}: {
  apartment: Pick<Apartment, 'id' | 'name'>;
}) {
  const apartmentId = apartment.id;
  const queryClient = useQueryClient();
  const [expenseId, setExpenseId] = useState<string>();
  const [manualOpen, setManualOpen] = useState(false);
  const [detailId, detailTransition] = usePopupTarget(expenseId);
  const { user } = useAuth();
  const canView = hasPermission(user, 'expense:view');
  const canManage = hasPermission(user, 'expense:manage');
  const query = useCardList(
    expensesControllerList,
    getExpensesControllerListQueryKey,
    { apartmentId, pageSize: 20 },
    { query: { enabled: canView } },
  );
  const expenses = query.data?.data.items ?? [];
  const total = query.data?.data.total ?? 0;

  if (!canView && !canManage) return null;

  return (
    <section>
      <div className={layoutStyles.detailListHeading}>
        <h2>
          <span className={apartmentStyles.apartmentExpensesTitle}>
            费用记录
            {canView && query.data && (
              <span className={apartmentStyles.apartmentExpenseCount}>
                {total} 笔
              </span>
            )}
          </span>
        </h2>
        {canManage && (
          <Button
            size="small"
            color="primary"
            onClick={() => setManualOpen(true)}
          >
            <AddOutline aria-hidden="true" /> 登记支出
          </Button>
        )}
      </div>
      {canView && (
        <div className={layoutStyles.listContent}>
          <AsyncContent
            loading={query.isLoading}
            error={query.isFetchNextPageError ? null : query.error}
            empty={!expenses.length}
            onRetry={() => void query.refetch()}
          >
            {expenses.map((expense) => (
              <ExpenseCard
                showBalance
                key={expense.id}
                expense={expense}
                onOpen={() => setExpenseId(expense.id)}
              />
            ))}
            {query.hasNextPage && (
              <InfiniteScroll
                key={query.listKey}
                hasMore={query.hasNextPage}
                loadMore={query.loadMore}
              />
            )}
          </AsyncContent>
        </div>
      )}
      {canView && detailId && (
        <ExpenseDetailPopup
          key={detailId}
          expenseId={detailId}
          transition={detailTransition}
          onClose={() => setExpenseId(undefined)}
        />
      )}
      {canManage && (
        <ManualExpensePopup
          visible={manualOpen}
          fixedApartment={apartment}
          onClose={() => setManualOpen(false)}
          onSaved={async () => {
            await queryClient.invalidateQueries();
            setManualOpen(false);
          }}
        />
      )}
    </section>
  );
}
