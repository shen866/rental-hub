import ActionButton from '../../components/ActionButton';
import { BillOutline, AddOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  useExpensesControllerList,
  type Apartment,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import DetailListSection from '../../components/DetailListSection';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import ExpenseDetailPopup from '../expenses/ExpenseDetailPopup';
import ManualExpensePopup from '../expenses/ManualExpensePopup';
import ApartmentExpenseListItem from './ApartmentExpenseListItem';
import apartmentStyles from './apartment-detail.module.css';
import recordStyles from '../../styles/record.module.css';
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
    <DetailListSection
      title={
        <span className={apartmentStyles.apartmentExpensesTitle}>
          费用记录
          {canView && query.isSuccess && (
            <span className={apartmentStyles.apartmentExpenseCount}>
              {total} 笔
            </span>
          )}
        </span>
      }
      extra={
        <div className={layoutStyles.inlineActions}>
          {canView && (
            <ActionButton
              icon={<BillOutline />}
              size="small"
              fill="none"
              color="primary"
              onClick={() =>
                void navigate(`/expenses?apartmentId=${apartmentId}`)
              }
            >
              查看全部费用
            </ActionButton>
          )}
          {canManage && (
            <ActionButton
              icon={<AddOutline />}
              size="small"
              color="primary"
              fill="outline"
              onClick={() => setManualOpen(true)}
            >
              登记支出
            </ActionButton>
          )}
        </div>
      }
    >
      {canView && (
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          empty={!expenses.length}
          onRetry={() => void query.refetch()}
        >
          <div className={recordStyles.recordList}>
            {expenses.map((expense) => (
              <ApartmentExpenseListItem
                key={expense.id}
                expense={expense}
                onOpen={() => setExpenseId(expense.id)}
              />
            ))}
          </div>
        </AsyncContent>
      )}
      {canView && expenseId && (
        <ExpenseDetailPopup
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
    </DetailListSection>
  );
}
