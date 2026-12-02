import { Card, Button } from 'antd-mobile';
import { RightOutline } from 'antd-mobile-icons';
import { Link, useNavigate } from 'react-router-dom';
import { useRemindersControllerList } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import { useAuth } from '../../auth/AuthContext';
import {
  canViewReminders,
  canOpenReminder,
  reminderPath,
} from '../reminders/reminders';
import cardStyles from '../../styles/card.module.css';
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
    <Card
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
      className={cardStyles.card}
      headerClassName={cardStyles.sectionHeading}
      title={<h2>待办事项</h2>}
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
                        {conflicts ? ` · ${conflicts} 项下游冲突` : ''}
                      </p>
                    </div>
                    <RightOutline aria-hidden="true" />
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      </AsyncContent>
    </Card>
  );
}
