import type { CSSProperties, Key, ReactNode } from 'react';
import styles from './DescriptionList.module.css';

export interface DescriptionItem {
  id?: Key;
  label: string;
  value: ReactNode;
  fullWidth?: boolean;
  valueClassName?: string;
}

/**
 * 展示只读字段。默认窄屏逐行、宽屏两列，可独立调整两端列数。
 * rows 将标签和值放在同一行，stacked 将标签放在值的上方。
 * 标签可能重复时传入稳定的 id，长文本可用 fullWidth 占满整行。
 */
export default function DescriptionList({
  items,
  layout = 'adaptive',
  mobileColumns = 1,
  desktopColumns = layout === 'rows' ? 1 : 2,
  className = '',
}: {
  items: readonly DescriptionItem[];
  layout?: 'adaptive' | 'rows' | 'stacked';
  mobileColumns?: 1 | 2;
  desktopColumns?: number;
  className?: string;
}) {
  const columns = {
    '--description-mobile-columns': mobileColumns,
    '--description-desktop-columns': desktopColumns,
  } as CSSProperties;

  return (
    <dl
      className={`${styles.list} ${className}`}
      style={columns}
      data-layout={layout}
      data-single-mobile-column={mobileColumns === 1 || undefined}
      data-single-desktop-column={desktopColumns === 1 || undefined}
    >
      {items.map(({ id, label, value, fullWidth, valueClassName }) => (
        <div
          className={styles.item}
          key={id ?? label}
          data-full-width={fullWidth || undefined}
        >
          <dt>{label}</dt>
          <dd className={valueClassName}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
