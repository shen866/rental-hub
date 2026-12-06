import type { ReactNode } from 'react';

export interface DescriptionItem {
  label: string;
  value: ReactNode;
}

/**
 * 按传入顺序展示标签和值，宽屏分两列，窄屏逐行排列。
 * 同一列表内使用唯一的 label。由调用方格式化 value 和空值占位。
 */
export default function DescriptionList({
  items,
  className = '',
}: {
  items: DescriptionItem[];
  className?: string;
}) {
  return (
    <dl
      className={`grid grid-cols-2 gap-y-4 gap-x-3 m-0 [@media(max-width:767px)]:grid-cols-1 [@media(max-width:767px)]:gap-0 ${className}`}
    >
      {items.map((item) => (
        <div
          className="min-w-0 [&_dt]:text-muted [&_dt]:text-ui-meta [&_dt]:leading-ui-body [&_dt]:mb-1 [&_dd]:m-0
            [&_dd]:text-ui-body [&_dd]:leading-ui-body [&_dd]:[overflow-wrap:anywhere]
            [@media(max-width:767px)]:grid [@media(max-width:767px)]:grid-cols-[minmax(5em,1fr)_minmax(0,1.8fr)]
            [@media(max-width:767px)]:items-baseline [@media(max-width:767px)]:gap-2
            [@media(max-width:767px)]:py-2 [@media(max-width:767px)]:[&+&]:[border-top:1px_solid_var(--line)]
            [@media(max-width:767px)]:[&_dt]:m-0 [@media(max-width:767px)]:[&_dd]:text-end"
          key={item.label}
        >
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
