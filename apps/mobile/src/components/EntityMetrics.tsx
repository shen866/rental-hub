import type { ReactNode } from 'react';
import metricStyles from '../styles/metric.module.css';

/** 排列列表卡片中的金额、日期等关键指标。 */
export default function EntityMetrics({
  items,
  compact = false,
}: {
  items: { label: string; value: ReactNode }[];
  compact?: boolean;
}) {
  return (
    <div
      className={`${metricStyles.entityMetrics}${compact ? ` ${metricStyles.compactMetrics}` : ''}`}
    >
      {items.map(({ label, value }) => (
        <div className={metricStyles.metric} key={label}>
          <span className={metricStyles.metricLabel}>{label}</span>
          <strong className={metricStyles.metricValue}>{value}</strong>
        </div>
      ))}
    </div>
  );
}
