import { Icon, plan } from '../ui/Icon';
type Metric = {
  label: string;
  value: string;
  coverage?: string;
  onClick: () => void;
};
export function Overview({
  metrics,
  onTasks,
  date,
}: {
  metrics: Metric[];
  onTasks?: () => void;
  date?: string;
}) {
  return (
    <section className="hero">
      {plan}
      <div className="between">
        <b>今日待办</b>
        {onTasks ? (
          <button type="button" onClick={onTasks}>
            查看任务 <Icon name="Right" size={14} />
          </button>
        ) : (
          <time>{date}</time>
        )}
      </div>
      <div className="focus">
        {metrics.map((m) => (
          <button
            key={m.label}
            disabled={!m.onClick}
            type="button"
            onClick={m.onClick}
          >
            <small>{m.label}</small>
            <strong>{m.value}</strong>
            {m.coverage && <small>{m.coverage}</small>}
          </button>
        ))}
      </div>
    </section>
  );
}
