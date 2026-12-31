import type { ReactNode } from 'react';
import { primaryAction } from './actionPriority';
import { clsx } from 'clsx';
import { ActionGridButton } from './ActionGridButton';
import type { IconName } from './Icon';

export type Action = {
  id: string;
  disabled?: boolean;
  primary?: boolean;
  danger?: boolean;
  icon: IconName;
  label: string;
  count?: number;
  onClick: () => void;
};
/**
 * 操作网格。详情内多项操作。
 * items 定义各操作，每行四项。标题后使用 gapBefore="sm"，父层已提供间距时使用 "none"。
 *
 * 同页已有主要按钮时使用 secondary，避免重复突出操作。
 * @example
 * ```tsx
 * <ActionGrid items={items} />
 * ```
 */
export function ActionGrid({
  items,
  children,
  secondary = false,
  gapBefore = 'lg',
}: {
  items: Action[];
  secondary?: boolean;
  children?: ReactNode;
  gapBefore?: 'none' | 'sm' | 'lg';
}) {
  if (!items.length && !children) return null;
  const main = secondary ? undefined : primaryAction(items);
  const ordered = [
    ...items.filter((item) => !item.danger),
    ...items.filter((item) => item.danger),
  ];
  return (
    <div
      data-drawer-surface=""
      className={clsx(
        'tw:grid tw:grid-cols-4 tw:auto-rows-fr tw:text-center tw:gap-action-gap tw:empty:hidden',
        gapBefore === 'lg' && 'tw:mt-group-gap',
        gapBefore === 'sm' && 'tw:mt-sm',
      )}
    >
      {ordered.map((action) => (
        <ActionGridButton
          key={action.id}
          {...action}
          primary={action === main}
        />
      ))}
      {children}
    </div>
  );
}
