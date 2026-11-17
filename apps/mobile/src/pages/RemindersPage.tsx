import { Button } from 'antd-mobile';
import { useNavigate } from 'react-router-dom';
import { useRemindersControllerList } from '@rental-hub/api-client';
import AsyncContent from '../components/AsyncContent';
import EntityCard from '../components/EntityCard';
import PageHeader from '../components/PageHeader';
import { formatDate } from '../lib/format';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';
import { canOpenReminder } from '../lib/reminders';
import layoutStyles from '../styles/layout.module.css';
import recordStyles from '../styles/record.module.css';

/** 汇总后端生成的到期、逾期及运营提醒。 */
export default function RemindersPage() {
  const pageHeader = <PageHeader title={'提醒'} back={'/'} />;
  const navigate = useNavigate();
  const { user } = useAuth();
  const allowed = hasPermission(user, 'reminder:view');
  const query = useRemindersControllerList({ query: { enabled: allowed } });
  const reminders = (query.data?.data ?? []).filter((reminder) =>
    canOpenReminder(reminder, user),
  );

  return (
    <div className={layoutStyles.page}>
      {pageHeader}
      <div className={layoutStyles.listContent}>
        <div className={layoutStyles.pageTitle}>
          <strong>业务提醒</strong>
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
            <div className={layoutStyles.entityList}>
              {reminders.map((reminder) => (
                <EntityCard
                  key={reminder.id}
                  title={reminder.title}
                  subtitle={reminder.description}
                  ariaLabel={`打开提醒：${reminder.title}`}
                  onClick={() => void navigate(reminder.path)}
                >
                  <div className={recordStyles.recordRowDescription}>
                    {reminder.dueDate
                      ? `截止 ${formatDate(reminder.dueDate)}`
                      : '无截止日期'}
                  </div>
                  <div className={layoutStyles.cardActions}>
                    <Button
                      size="small"
                      onClick={(event) => {
                        event.stopPropagation();
                        void navigate(reminder.path);
                      }}
                    >
                      前往处理
                    </Button>
                  </div>
                </EntityCard>
              ))}
            </div>
          </AsyncContent>
        )}
      </div>
    </div>
  );
}
