import type { ReactNode } from 'react';

export interface DescriptionItem {
  label: string;
  value: ReactNode;
}

/** 详情字段双列展示，空值统一由调用方格式化。 */
export default function DescriptionList({
  items,
}: {
  items: DescriptionItem[];
}) {
  return (
    <dl className="description-grid">
      {items.map((item) => (
        <div className="description-item" key={item.label}>
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
