import {
  CalendarOutlined,
  ClockCircleOutlined,
  FileTextOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { useState } from 'react';
import { Empty, Pagination } from 'antd';
import { useNavigate } from 'react-router-dom';
import type { ReminderItemDto } from '@rental-hub/api-client';
import { PageCard } from '../../../components';
import TodoItem from './TodoItem';

const PAGE_SIZE = 8;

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
  const [page, setPage] = useState(1);
  const current = Math.min(page, Math.ceil(reminders.length / PAGE_SIZE)) || 1;
  const offset = (current - 1) * PAGE_SIZE;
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
          {reminders.slice(offset, offset + PAGE_SIZE).map((reminder) => {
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
      <Pagination
        size="small"
        align="end"
        style={{ paddingInline: 12 }}
        hideOnSinglePage
        showSizeChanger={false}
        current={current}
        pageSize={PAGE_SIZE}
        total={reminders.length}
        onChange={setPage}
      />
    </PageCard>
  );
}
