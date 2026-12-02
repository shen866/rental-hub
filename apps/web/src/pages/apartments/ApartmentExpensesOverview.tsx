import { Button } from 'antd-mobile';
import { AddOutline, BillOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  useExpensesControllerList,
  type Apartment,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import ExpenseDetailPopup from '../expenses/ExpenseDetailPopup';
import ManualExpensePopup from '../expenses/ManualExpensePopup';
import ExpenseCard from '../expenses/ExpenseCard';
import cardListStyles from '../../styles/card-list.module.css';
import apartmentStyles from './ApartmentExpensesOverview.module.css';
import layoutStyles from '../../styles/layout.module.css';

/** 展示当前公寓的费用记录并提供就地登记入口。 */
export default function ApartmentExpensesOverview({
  apartment,
}: {
  apartment: Pick<Apartment, 'id' | 'name'>;
}) {
  const apartmentId = apartment.id;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [expenseId, setExpenseId] = useState<string>();
  const [manualOpen, setManualOpen] = useState(false);
  const { user } = useAuth();
  const desktop = useDesktopLayout();
  const canView = hasPermission(user, 'expense:view');
  const canManage = hasPermission(user, 'expense:manage');
  const query = useExpensesControllerList(
    { apartmentId, pageSize: 5 },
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
            {canView && query.isSuccess && (
              <span className={apartmentStyles.apartmentExpenseCount}>
                {total} 笔
              </span>
            )}
          </span>
        </h2>
        <div className={layoutStyles.inlineActions}>
          {canView && (
            <Button
              size="small"
              fill="none"
              color="primary"
              onClick={() =>
                void navigate(`/expenses?apartmentId=${apartmentId}`)
              }
            >
              <BillOutline aria-hidden="true" />
              查看全部费用
            </Button>
          )}
        </div>
      </div>
      <section className={`${layoutStyles.listContent} ${cardListStyles.list}`}>
        {canManage && (
          <div className={cardListStyles.create}>
            <Button
              size={desktop ? 'small' : 'middle'}
              shape={desktop ? 'default' : 'rounded'}
              color="primary"
              onClick={() => setManualOpen(true)}
            >
              <AddOutline aria-hidden="true" /> 登记支出
            </Button>
          </div>
        )}
        {canView && (
          <AsyncContent
            loading={query.isLoading}
            error={query.error}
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
          </AsyncContent>
        )}
      </section>
      {canView && expenseId && (
        <ExpenseDetailPopup
          key={expenseId}
          expenseId={expenseId}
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
