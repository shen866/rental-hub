import { AddOutline, UnorderedListOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  useExpensesControllerList,
  type Apartment,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import Section from '../../components/Section';
import IconActionButton from '../../components/IconActionButton';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import ManualExpensePopup from '../expenses/ManualExpensePopup';
import ApartmentExpenseListItem from './ApartmentExpenseListItem';
import apartmentStyles from './apartment-detail.module.css';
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
    <Section
      title="费用记录"
      headingClassName={apartmentStyles.apartmentExpensesHeading}
      extra={
        <>
          {canView && (
            <strong className={apartmentStyles.apartmentExpenseCount}>
              {query.isLoading || query.isError ? '—' : `${total} 笔`}
            </strong>
          )}
          <div className={apartmentStyles.apartmentIconActions}>
            {canView && (
              <IconActionButton
                label="查看全部费用记录"
                icon={<UnorderedListOutline />}
                onClick={() =>
                  void navigate(`/expenses?apartmentId=${apartmentId}`)
                }
              />
            )}
            {canManage && (
              <IconActionButton
                label="登记支出"
                icon={<AddOutline />}
                onClick={() => setManualOpen(true)}
              />
            )}
          </div>
        </>
      }
    >
      {canView && (
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          empty={!expenses.length}
          onRetry={() => void query.refetch()}
        >
          <div className={layoutStyles.entityList}>
            {expenses.map((expense) => (
              <ApartmentExpenseListItem key={expense.id} expense={expense} />
            ))}
          </div>
        </AsyncContent>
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
    </Section>
  );
}
