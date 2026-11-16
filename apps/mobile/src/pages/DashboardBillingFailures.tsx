import {
  useBillsControllerFailures,
  useExpensesControllerFailures,
} from '@rental-hub/api-client';
import { Collapse } from 'antd-mobile';
import { useAuth } from '../auth/AuthContext';
import Section from '../components/Section';
import { formatDate } from '../lib/format';
import { hasPermission } from '../lib/permissions';

/** 在工作台显示当前账号可查看的未处理出账失败。 */
export default function DashboardBillingFailures() {
  const { user } = useAuth();
  const canViewBills = hasPermission(user, 'bill:view');
  const canViewExpenses = hasPermission(user, 'expense:view');
  const bills = useBillsControllerFailures({
    query: { enabled: canViewBills },
  });
  const expenses = useExpensesControllerFailures({
    query: { enabled: canViewExpenses },
  });
  const groups = [
    {
      title: '应收账单',
      target: '租约',
      records: canViewBills ? (bills.data?.data ?? []) : [],
    },
    {
      title: '应付支出',
      target: '拿房合同',
      records: canViewExpenses ? (expenses.data?.data ?? []) : [],
    },
  ].filter(({ records }) => records.length > 0);

  if (!groups.length) return null;

  return (
    <Section title="出账失败" className="dashboard-billing-failures">
      <Collapse accordion>
        {groups.map(({ title, target, records }) => (
          <Collapse.Panel key={title} title={`${title} · ${records.length} 笔`}>
            <div className="record-list">
              {records.map((record) => (
                <div className="record-row" key={record.id}>
                  <strong className="record-row-title">
                    {target} {record.targetId.slice(0, 8)}
                  </strong>
                  <p className="record-row-description">
                    出账截至 {formatDate(record.throughDate)}
                  </p>
                  {record.error && (
                    <p className="record-row-description">{record.error}</p>
                  )}
                </div>
              ))}
            </div>
          </Collapse.Panel>
        ))}
      </Collapse>
    </Section>
  );
}
