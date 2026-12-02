import { RightOutline } from 'antd-mobile-icons';
import { Link, useSearchParams } from 'react-router-dom';
import { useRemindersControllerList } from '@rental-hub/api-client';
import { Card, NavBar } from 'antd-mobile';
import cardStyles from '../../styles/card.module.css';
import AsyncContent from '../../components/AsyncContent';
import usePageBack from '../../hooks/usePageBack';
import { formatDate } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { canViewReminders, canOpenReminder, reminderPath } from './reminders';
import headerStyles from '../../styles/page-header.module.css';
import layoutStyles from '../../styles/layout.module.css';
import recordStyles from '../../styles/record.module.css';

/** 汇总后端生成的到期、逾期及运营提醒。 */
export default function RemindersPage() {
  const goBack = usePageBack();
  const [params] = useSearchParams();
  const { user } = useAuth();

  const allowed = canViewReminders(user);

  const query = useRemindersControllerList({ query: { enabled: allowed } });

  const checkoutOnly = params.get('type') === 'CHECKOUT_PENDING';
  const title = checkoutOnly ? '待退租结算' : '业务提醒';
  const pageHeader = (
    <header className={headerStyles.pageHeader}>
      <NavBar className={headerStyles.pageHeaderNav} onBack={() => goBack('/')}>
        <h1>{checkoutOnly ? title : '提醒'}</h1>
      </NavBar>
    </header>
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
                <Link
                  className={cardStyles.cardLink}
                  key={reminder.id}
                  to={reminderPath(reminder)}
                >
                  <Card>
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
                  </Card>
                </Link>
              ))}
            </div>
          </AsyncContent>
        )}
      </div>
    </div>
  );
}
