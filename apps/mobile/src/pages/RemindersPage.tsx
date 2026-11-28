import { RightOutline } from 'antd-mobile-icons';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useRemindersControllerList } from '@rental-hub/api-client';
import AsyncContent from '../components/AsyncContent';
import PageHeader from '../components/PageHeader';
import { formatDate } from '../lib/format';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';
import { canOpenReminder } from '../lib/reminders';
import layoutStyles from '../styles/layout.module.css';
import recordStyles from '../styles/record.module.css';

/** 汇总后端生成的到期、逾期及运营提醒。 */
export default function RemindersPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const allowed = hasPermission(user, 'reminder:view');

  const query = useRemindersControllerList({ query: { enabled: allowed } });

  const checkoutOnly = params.get('type') === 'CHECKOUT_PENDING';
  const title = checkoutOnly ? '待退租结算' : '业务提醒';
  const pageHeader = (
    <PageHeader title={checkoutOnly ? title : '提醒'} back="/" />
  );
  const reminders = (query.data?.data ?? []).filter(
    (reminder) =>
      (!checkoutOnly || reminder.type === 'CHECKOUT_PENDING') &&
      canOpenReminder(reminder, user),
  );

  return (
    <div className={layoutStyles.page}>
      {pageHeader}
      <div className={layoutStyles.listContent}>
        <div className={layoutStyles.pageTitle}>
          <strong>{title}</strong>
        </div>
        {!allowed ? (
          <p className={layoutStyles.emptyHint}>当前账号没有查看提醒的权限。</p>
        ) : (
          <AsyncContent
            loading={query.isLoading}
            error={query.error}
            empty={!reminders.length}
            onRetry={() => void query.refetch()}
          >
            <div className={recordStyles.recordList}>
              {reminders.map((reminder) => (
                <button
                  type="button"
                  className={recordStyles.recordRow}
                  key={reminder.id}
                  onClick={() => void navigate(reminder.path)}
                >
                  <div className={recordStyles.recordRowMain}>
                    <div>
                      <div className={recordStyles.recordRowTitle}>
                        {reminder.title}
                      </div>
                      <p className={recordStyles.recordRowDescription}>
                        {reminder.description}
                      </p>
                      <p className={recordStyles.recordRowDescription}>
                        {reminder.dueDate
                          ? `截止 ${formatDate(reminder.dueDate)}`
                          : '无截止日期'}
                      </p>
                    </div>
                    <RightOutline aria-hidden="true" />
                  </div>
                </button>
              ))}
            </div>
          </AsyncContent>
        )}
      </div>
    </div>
  );
}
