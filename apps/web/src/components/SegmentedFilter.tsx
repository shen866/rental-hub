import type { ReactNode } from 'react';

export interface SegmentItem {
  key: string;
  label: ReactNode;
  /** 分段计数（如「待收 96」） */
  count?: number;
}

interface SegmentedFilterProps {
  items: SegmentItem[];
  value: string;
  onChange: (key: string) => void;
  className?: string;
}

/**
 * 分段筛选器：状态分布一眼可见（antd Segmented 风格，带数量）。
 * 列表页统一用「分段 + 计数」替代下拉筛选状态。
 */
export default function SegmentedFilter({
  items,
  value,
  onChange,
  className,
}: SegmentedFilterProps) {
  return (
    <div className={`ux-seg${className ? ` ${className}` : ''}`}>
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          className={value === item.key ? 'active' : ''}
          onClick={() => onChange(item.key)}
        >
          {item.label}
          {item.count !== undefined && (
            <span className="cnt">{item.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}
