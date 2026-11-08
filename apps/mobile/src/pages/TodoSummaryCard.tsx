import { Badge, Card } from 'antd-mobile';
import { RightOutline } from 'antd-mobile-icons';
import type { ReactNode } from 'react';

interface TodoMetric {
  label: string;
  value: string;
  danger?: boolean;
}

/** 紧凑型待办卡片，左侧展示身份与数量，右侧按需展示关键指标。 */
export default function TodoSummaryCard({
  title,
  icon,
  count,
  metrics,
  onClick,
}: {
  title: string;
  icon: ReactNode;
  count: number;
  metrics: TodoMetric[];
  onClick: () => void;
}) {
  return (
    <div
      className="todo-card"
      role="button"
      tabIndex={0}
      aria-label={`查看${title}列表`}
      onClick={onClick}
      onKeyDown={(event) => {
        if (event.key === 'Enter') onClick();
        if (event.key === ' ') {
          event.preventDefault();
          onClick();
        }
      }}
    >
      <Card>
        <div className="todo-card-content">
          <div className="todo-card-identity">
            <span className="todo-card-icon">{icon}</span>
            <h3>{title}</h3>
            <Badge content={count || null} />
          </div>
          <div className="todo-card-data">
            {metrics.map((metric) => (
              <div
                className={`todo-inline-metric ${metric.danger ? 'danger' : ''}`}
                key={metric.label}
              >
                <span>{metric.label}</span>
                <strong>{metric.value}</strong>
              </div>
            ))}
            <RightOutline />
          </div>
        </div>
      </Card>
    </div>
  );
}
