import type { ReactNode } from 'react';

/** 排列列表卡片中的金额、日期等关键指标。 */
export default function EntityMetrics({
  items,
}: {
  items: { label: string; value: ReactNode }[];
}) {
  return (
    <div className="entity-metrics">
      {items.map(({ label, value }) => (
        <div className="metric" key={label}>
          <span className="metric-label">{label}</span>
          <strong className="metric-value">{value}</strong>
        </div>
      ))}
    </div>
  );
}
