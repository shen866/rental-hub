import { Button } from 'antd-mobile';
import { RightOutline } from 'antd-mobile-icons';
import { useNavigate } from 'react-router-dom';
import { useRemindersControllerList } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import Section from '../../components/Section';
import { useAuth } from '../../auth/AuthContext';
import {
  canViewReminders,
  canOpenReminder,
  reminderPath,
} from '../reminders/reminders';
import recordStyles from '../../styles/record.module.css';

const REMINDER_LIMIT = 3;

/** 工作台展示后端排序的业务提醒。 */
export default function DashboardReminders() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const allowed = canViewReminders(user);
  const query = useRemindersControllerList({ query: { enabled: allowed } });
  const reminders = (query.data?.data ?? []).filter((reminder) =>
    canOpenReminder(reminder, user),
  );

  if (!allowed) return null;

  return (
    <Section
      title="待办事项"
      extra={
        <Button
          size="small"
          color="primary"
          fill="none"
          onClick={() => void navigate('/reminders')}
        >
          全部
        </Button>
      }
    >
      <AsyncContent
        loading={query.isLoading}
        error={query.error}

        onRetry={() => void query.refetch()}
      >
        <div className={recordStyles.recordList}>
          {!reminders.length && (
            <p className={recordStyles.recordRowDescription}>
              当前没有待办事项
            </p>
          )}
          {reminders.slice(0, REMINDER_LIMIT).map((reminder) => {
            const conflicts = Array.isArray(reminder.metadata?.conflicts)
              ? reminder.metadata.conflicts.length
              : 0;
            return (
              <button
                type="button"
                className={recordStyles.recordRow}
                key={reminder.id}
                onClick={() => void navigate(reminderPath(reminder))}
              >
                <div className={recordStyles.recordRowMain}>
                  <div>
                    <div className={recordStyles.recordRowTitle}>
                      {reminder.title}
                    </div>
                    <p className={recordStyles.recordRowDescription}>
                      {reminder.description}
                      {conflicts ? ` · ${conflicts} 项下游冲突` : ''}
                    </p>
                  </div>
                  <RightOutline aria-hidden="true" />
                </div>
              </button>
            );
          })}
        </div>
      </AsyncContent>
    </Section>
  );
}
