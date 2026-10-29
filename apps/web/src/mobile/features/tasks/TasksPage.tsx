import { Button, Tabs } from 'antd-mobile';
import { RightOutline } from 'antd-mobile-icons';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ListState, PageHeader } from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';
import { buildRentalTasks, taskFilters, type TaskFilter } from './taskModel';

export default function TasksPage() {
  const navigate = useNavigate();
  const [filter, setFilter] = useState<TaskFilter>('全部');
  const { bills, leases, readings, checkouts, loading, error, retry } =
    useRentalData();
  const tasks = useMemo(
    () => buildRentalTasks({ bills, leases, readings, checkouts }),
    [bills, leases, readings, checkouts],
  );
  const filtered = tasks.filter(
    (task) => filter === '全部' || task.kind === filter,
  );

  return (
    <div className="page standard-page tasks-page">
      <PageHeader title="待办" description="按紧急程度处理今天的工作" />
      <Tabs
        className="soft-tabs"
        stretch={false}
        activeKey={filter}
        onChange={(key) => setFilter(key as TaskFilter)}
      >
        {taskFilters.map((key) => (
          <Tabs.Tab title={key} key={key} />
        ))}
      </Tabs>
      <div className="list-caption">
        {filtered.length} 项待处理<span>完成后自动从队列移除</span>
      </div>
      <ListState
        loading={loading}
        error={error}
        onRetry={() => void retry()}
        empty={!filtered.length}
        emptyText="当前没有待办，所有工作都已处理"
      />
      <section className="task-list" aria-label={`${filter}待办`}>
        {filtered.map((task) => (
          <Button
            fill="none"
            className="task-list-row"
            key={task.id}
            onClick={() => void navigate(task.path)}
          >
            <span className={`task-kind task-kind-${task.kind}`}>
              {task.kind}
            </span>
            <span className="task-list-content">
              <strong>{task.title}</strong>
              <small>{task.description}</small>
            </span>
            <RightOutline />
          </Button>
        ))}
      </section>
    </div>
  );
}
