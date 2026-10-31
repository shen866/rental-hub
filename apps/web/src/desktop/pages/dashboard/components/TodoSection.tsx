import {
  CalendarOutlined,
  ClockCircleOutlined,
  FileTextOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { Empty } from 'antd';
import { useNavigate } from 'react-router-dom';
import type { ReminderItemDto } from '@rental-hub/api-client';
import { PageCard } from '../../../components';
import TodoItem from './TodoItem';

const icons = {
  FIRST_PAYMENT: <FileTextOutlined />,
  OVERDUE: <ClockCircleOutlined />,
  METER_READING: <SearchOutlined />,
  CHECKOUT_PENDING: <FileTextOutlined />,
  LEASE_EXPIRING: <CalendarOutlined />,
  MASTER_EXPIRING: <CalendarOutlined />,
  LONG_VACANCY: <CalendarOutlined />,
};

/** 统一待办队列，级别与冲突信息均由后端提供。 */
export default function TodoSection({
  reminders,
}: {
  reminders: ReminderItemDto[];
}) {
  const navigate = useNavigate();
  return (
    <PageCard
      title="今日待办"
      bodyStyle={reminders.length === 0 ? { padding: 24 } : { padding: 0 }}
    >
      {reminders.length === 0 ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="今日暂无待办，一切正常"
        />
      ) : (
        <div className="ux-todo-list">
          {reminders.slice(0, 8).map((reminder) => {
            const conflicts =
              (reminder.metadata.conflicts as unknown[] | undefined) ?? [];
            return (
              <TodoItem
                key={reminder.id}
                tone={
                  reminder.level >= 3
                    ? 'red'
                    : reminder.level >= 1
                      ? 'amber'
                      : 'blue'
                }
                icon={icons[reminder.type] ?? <CalendarOutlined />}
                title={reminder.title}
                sub={`${reminder.description}${conflicts.length ? ` · ${conflicts.length} 份下游冲突` : ''}`}
                goText="去处理 →"
                onClick={() => void navigate(reminder.path)}
              />
            );
          })}
        </div>
      )}
    </PageCard>
  );
}
