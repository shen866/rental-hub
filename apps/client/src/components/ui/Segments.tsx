import { clsx } from 'clsx';
import { type CSSProperties } from 'react';
import { flatButtonClasses } from './controlStyles';
import { type IconName, Icon } from './Icon';

type SegmentProps<T extends string> = {
  label: string;
  items: readonly { value: T; label: string; icon?: IconName }[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  className?: string;
};
/** 按稳定值切换互斥项，图标选项仍使用标签作为可访问名称。 */
export function Segments<T extends string>({
  items,
  label,
  value,
  onChange,
  disabled = false,

  className,
}: SegmentProps<T>) {
  const icons = items.length > 0 && items.every((item) => item.icon);
  const active = items.findIndex((item) => item.value === value);
  return (
    <div
      className={clsx(
        className ?? (icons ? '' : 'tw:mb-lg'),
        icons
          ? clsx(
              flatButtonClasses,
              'tw:flex tw:relative tw:flex-none',
              'tw:bg-track tw:rounded-group tw:p-0.75',
            )
          : segStyle,
      )}
      role="group"
      aria-label={label}
      style={
        icons ? ({ '--idx': Math.max(0, active) } as CSSProperties) : undefined
      }
    >
      {icons && active >= 0 && (
        <i
          className={clsx(
            'tw:absolute',
            'tw:w-10 tw:h-10',
            'tw:bg-surface tw:rounded-button tw:shadow-selection',
            'tw:[transform:translateX(calc(var(--idx)_*_100%))] tw:[transition:transform_0.18s]',
            'tw:motion-reduce:[transition:none]',
          )}
        />
      )}
      {items.map((item) => (
        <button
          type="button"
          key={item.value}
          disabled={disabled}
          title={item.icon ? item.label : undefined}
          aria-label={item.icon ? item.label : undefined}
          className={
            icons
              ? clsx(
                  'tw:relative',
                  'tw:w-10 tw:h-10 tw:min-h-10',
                  'tw:text-secondary',
                  'tw:rounded-button',
                  'tw:aria-pressed:text-accent',
                  'tw:focus-visible:-outline-offset-3',
                )
              : clsx(
                  segmentButtonClasses,
                  'tw:max-desktop:text-label tw:max-narrow:text-caption',
                )
          }
          aria-pressed={value === item.value}
          onClick={() => onChange(item.value)}
        >
          {item.icon ? <Icon name={item.icon} size={20} /> : item.label}
        </button>
      ))}
    </div>
  );
}

export const segStyle = clsx(
  flatButtonClasses,
  'tw:flex tw:bg-track tw:p-0.75 tw:rounded-group',
);

export const segmentButtonClasses = clsx(
  'tw:flex-1',
  'tw:text-secondary tw:font-medium',
  'tw:min-h-10 tw:px-xs',
  'tw:rounded-button',
  'tw:aria-pressed:bg-surface tw:aria-pressed:text-accent tw:aria-pressed:shadow-selection',
  'tw:aria-pressed:font-semibold',
  'tw:focus-visible:-outline-offset-3',
);
