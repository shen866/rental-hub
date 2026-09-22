import { Segmented } from 'antd';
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
 * 分段筛选器：基于 antd Segmented，状态分布一眼可见（带数量）。
 * 列表页统一用「分段 + 计数」替代下拉筛选状态。
 */
export default function SegmentedFilter({
  items,
  value,
  onChange,
  className,
}: SegmentedFilterProps) {
  return (
    <div className="ux-segmented-scroll">
      <Segmented
        className={className}
        value={value}
        onChange={(key) => onChange(String(key))}
        options={items.map((item) => ({
          value: item.key,
          label: (
            <span>
              {item.label}
              {item.count !== undefined && (
                <span
                  style={{
                    marginLeft: 4,
                    color: 'var(--text-3)',
                    fontSize: 12,
                  }}
                >
                  {item.count}
                </span>
              )}
            </span>
          ),
        }))}
      />
    </div>
  );
}
