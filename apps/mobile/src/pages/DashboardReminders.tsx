import { Button } from 'antd-mobile';
import { useNavigate } from 'react-router-dom';
import { useRemindersControllerList } from '@rental-hub/api-client';
import AsyncContent from '../components/AsyncContent';
import EntityCard from '../components/EntityCard';
import Section from '../components/Section';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';
import { canOpenReminder } from '../lib/reminders';

const REMINDER_LIMIT = 8;

/** 工作台展示后端排序的今日业务提醒。 */
export default function DashboardReminders() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const allowed = hasPermission(user, 'reminder:view');
  const query = useRemindersControllerList({ query: { enabled: allowed } });
  const reminders = (query.data?.data ?? []).filter((reminder) =>
    canOpenReminder(reminder, user),
  );

  if (!allowed) return null;

  return (
    <Section
      title="今日待办"
      extra={
        <Button
          size="small"
          fill="none"
          onClick={() => void navigate('/reminders')}
        >
          全部提醒
        </Button>
      }
    >
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty={!reminders.length}
        onRetry={() => void query.refetch()}
      >
        <div className="record-list">
          {reminders.slice(0, REMINDER_LIMIT).map((reminder) => {
            const conflicts = Array.isArray(reminder.metadata?.conflicts)
              ? reminder.metadata.conflicts.length
              : 0;
            return (
              <EntityCard
                key={reminder.id}
                title={reminder.title}
                subtitle={`${reminder.description}${conflicts ? ` · ${conflicts} 项下游冲突` : ''}`}
                ariaLabel={`打开提醒：${reminder.title}`}
                onClick={() => void navigate(reminder.path)}
              >
                <Button
                  size="small"
                  color="primary"
                  fill="none"
                  onClick={(event) => {
                    event.stopPropagation();
                    void navigate(reminder.path);
                  }}
                >
                  前往处理
                </Button>
              </EntityCard>
            );
          })}
        </div>
      </AsyncContent>
    </Section>
  );
}
