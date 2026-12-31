import { clsx } from 'clsx';
import type { Action } from './ActionGrid';
import { Badge } from './Badge';
import { Icon } from './Icon';

const styles = {
  normal: 'tw:bg-surface tw:text-text',
  primary: 'tw:bg-brand tw:text-inverse',
  danger: 'tw:bg-error-bg tw:text-error-fg',
  disabled:
    'tw:bg-neutral-bg tw:text-disabled tw:disabled:opacity-100 tw:grayscale',
};

/** 由独立任务管理确认状态时，作为 ActionGrid 的子项使用。 */
export function ActionGridButton({
  disabled,
  primary,
  danger,
  icon,
  label,
  count,
  onClick,
}: Omit<Action, 'id'>) {
  const variant = disabled
    ? 'disabled'
    : danger
      ? 'danger'
      : primary
        ? 'primary'
        : 'normal';
  return (
    <button
      className={clsx(
        'tw:w-full tw:min-w-0 tw:p-[var(--action-pad)]',
        'tw:aspect-[10/9] tw:h-full tw:min-h-min tw:flex-col tw:gap-xs',
        'tw:font-normal tw:text-caption tw:wrap-anywhere',
        'tw:focus-visible:outline-accent',
        'tw:rounded-card tw:shadow-card',
        styles[variant],
        'tw:max-phone:text-micro',
      )}
      disabled={disabled}
      type="button"
      onClick={onClick}
    >
      <span
        className={clsx(
          'tw:relative tw:grid tw:place-items-center',
          variant === 'normal' && 'tw:text-accent',
        )}
      >
        <Icon name={icon} size={21} />
        <Badge label={count + ' 项待办'} count={count} />
      </span>
      <b>{label}</b>
    </button>
  );
}
