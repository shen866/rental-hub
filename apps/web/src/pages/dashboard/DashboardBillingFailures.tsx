import {
  useBillsControllerFailures,
  useExpensesControllerFailures,
} from '@rental-hub/api-client';
import { Card, Collapse } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import BillingFailureItem from './BillingFailureItem';
import cardStyles from '../../styles/card.module.css';
import dashboardBillingStyles from './DashboardBillingFailures.module.css';
import recordStyles from '../../styles/record.module.css';

/** 在工作台显示当前账号可查看的未处理出账失败。 */
export default function DashboardBillingFailures() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const canViewBills = hasPermission(user, 'bill:view');
  const canViewExpenses = hasPermission(user, 'expense:view');
  const bills = useBillsControllerFailures({
    query: { enabled: canViewBills },
  });
  const expenses = useExpensesControllerFailures({
    query: { enabled: canViewExpenses },
  });
  const refreshBills = async () => {
    await bills.refetch();
    await queryClient.invalidateQueries({
      queryKey: ['/api/v1/staff/bills'],
      refetchType: 'inactive',
    });
  };
  const refreshExpenses = async () => {
    await expenses.refetch();
    await queryClient.invalidateQueries({
      queryKey: ['/api/v1/staff/expenses'],
      refetchType: 'inactive',
    });
  };
  const groups = [
    {
      title: '账单',
      target: '租约',
      kind: 'RECEIVABLE' as const,
      records: canViewBills ? (bills.data?.data ?? []) : [],
      canManage: hasPermission(user, 'bill:manage'),
      onRetried: refreshBills,
    },
    {
      title: '应付支出',
      target: '拿房合同',
      kind: 'PAYABLE' as const,
      records: canViewExpenses ? (expenses.data?.data ?? []) : [],
      canManage: hasPermission(user, 'expense:manage'),
      onRetried: refreshExpenses,
    },
  ].filter(({ records }) => records.length > 0);

  if (!groups.length) return null;

  return (
    <section aria-labelledby="failures-heading">
      <h2 id="failures-heading" className={cardStyles.sectionHeading}>
        出账失败
      </h2>
      <Card
        className={`${cardStyles.card} ${dashboardBillingStyles.dashboardBillingFailures}`}
      >
        <Collapse accordion>
          {groups.map(
            ({ title, target, kind, records, canManage, onRetried }) => (
              <Collapse.Panel
                key={title}
                title={`${title} · ${records.length} 笔`}
              >
                <div className={recordStyles.recordList}>
                  {records.map((record) => (
                    <BillingFailureItem
                      key={record.id}
                      record={record}
                      target={target}
                      kind={kind}
                      canManage={canManage}
                      onRetried={onRetried}
                    />
                  ))}
                </div>
              </Collapse.Panel>
            ),
          )}
        </Collapse>
      </Card>
    </section>
  );
}
