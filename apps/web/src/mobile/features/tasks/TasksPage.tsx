import { Button, Tabs, Tag } from 'antd-mobile';
import { RightOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useRemindersControllerList,
  type ReminderItemDto,
} from '@rental-hub/api-client';
import { ListState } from '../../components/UI';

const filters = [
  '全部',
  '首款',
  '收款',
  '抄表',
  '退租',
  '续租',
  '空置',
] as const;
type TaskFilter = (typeof filters)[number];

const typeLabels: Record<string, string> = {
  FIRST_PAYMENT: '首款',
  OVERDUE: '收款',
  METER_READING: '抄表',
  CHECKOUT_PENDING: '退租',
  LEASE_EXPIRING: '续租',
  MASTER_EXPIRING: '续租',
  LONG_VACANCY: '空置',
};

function matches(type: string, filter: TaskFilter) {
  return filter === '全部' || typeLabels[type] === filter;
}

/** 后端统一待办队列，包含分级提醒与处理深链。 */
export default function TasksPage() {
  const navigate = useNavigate();
  const [filter, setFilter] = useState<TaskFilter>('全部');
  const query = useRemindersControllerList();
  const tasks = (query.data?.data ?? []).filter((task) =>
    matches(task.type, filter),
  );

  return (
    <div className="page standard-page tasks-page">
      <Tabs
        className="soft-tabs"
        stretch={false}
        activeKey={filter}
        onChange={(key) => setFilter(key as TaskFilter)}
      >
        {filters.map((key) => (
          <Tabs.Tab title={key} key={key} />
        ))}
      </Tabs>
      <div className="list-caption">
        {tasks.length} 项待处理<span>完成后自动从队列移除</span>
      </div>
      <ListState
        loading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        empty={!tasks.length}
        emptyText="当前没有待办，所有工作都已处理"
      />
      <section className="task-list" aria-label={`${filter}待办`}>
        {tasks.map((task) => (
          <ReminderRow
            key={task.id}
            task={task}
            onOpen={() => void navigate(task.path)}
          />
        ))}
      </section>
    </div>
  );
}

function ReminderRow({
  task,
  onOpen,
}: {
  task: ReminderItemDto;
  onOpen: () => void;
}) {
  const conflicts = (task.metadata.conflicts as unknown[] | undefined) ?? [];
  return (
    <Button fill="none" className="task-list-row" onClick={onOpen}>
      <Tag
        color={
          task.level >= 3 ? 'danger' : task.level >= 1 ? 'warning' : 'primary'
        }
      >
        {typeLabels[task.type] ?? '待办'}
      </Tag>
      <span className="task-list-content">
        <strong>{task.title}</strong>
        <small>{task.description}</small>
        {conflicts.length > 0 && (
          <small>含 {conflicts.length} 份下游边界冲突</small>
        )}
        {task.windowDays != null && <small>{task.windowDays} 天预警窗口</small>}
      </span>
      <RightOutline />
    </Button>
  );
}
