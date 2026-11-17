import { AddOutline, UnorderedListOutline } from 'antd-mobile-icons';
import { useNavigate } from 'react-router-dom';
import { useExpensesControllerList } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import Section from '../../components/Section';
import IconActionButton from '../../components/IconActionButton';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import ApartmentExpenseListItem from './ApartmentExpenseListItem';
import apartmentStyles from './apartment-detail.module.css';
import layoutStyles from '../../styles/layout.module.css';

/** 展示公寓费用记录，完整记录统一在账务的应付支出中管理。 */
export default function ApartmentExpensesOverview({
  apartmentId,
}: {
  apartmentId: string;
}) {
  const navigate = useNavigate();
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
                onClick={() =>
                  void navigate(
                    `/expenses?apartmentId=${apartmentId}&action=manual`,
                  )
                }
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
    </Section>
  );
}
