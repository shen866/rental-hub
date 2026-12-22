import { clsx } from 'clsx';
/**
 * 数字角标。提醒待办数量。
 * 放在有定位的父元素内。只显示正数，超过 99 显示 99+。
 *
 * @example
 * ```tsx
 * <Badge count={pendingCount} />
 * ```
 */
export function Badge({ count, label }: { count?: number; label?: string }) {
  return count && count > 0 ? (
    <span
      aria-hidden={!label}
      aria-label={label}
      role={label ? 'img' : undefined}
      className={clsx(
        'tw:absolute tw:-top-1.25 tw:-right-1.5',
        'tw:bg-notification tw:rounded-xl tw:[font-family:system-ui] tw:shadow-badge',
        'tw:min-w-4.75 tw:h-4.75 tw:px-xs',
        'tw:text-inverse tw:font-semibold tw:text-micro tw:leading-4.75',
        'tw:max-desktop:-top-0.75 tw:max-desktop:-right-1.25 tw:max-desktop:min-w-4.25',
        'tw:max-desktop:h-4.25 tw:max-desktop:leading-4.25 tw:max-desktop:text-fine',
      )}
    >
      {count > 99 ? '99+' : count}
    </span>
  ) : null;
}
