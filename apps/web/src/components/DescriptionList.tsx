import type { ReactNode } from 'react';
import descriptionStyles from './DescriptionList.module.css';

export interface DescriptionItem {
  label: string;
  value: ReactNode;
}

/** 详情字段按可用空间排列，空值统一由调用方格式化。 */
export default function DescriptionList({
  items,
  className = '',
}: {
  items: DescriptionItem[];
  className?: string;
}) {
  return (
    <dl className={`${descriptionStyles.descriptionGrid} ${className}`}>
      {items.map((item) => (
        <div className={descriptionStyles.descriptionItem} key={item.label}>
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
