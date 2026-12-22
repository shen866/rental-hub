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
      className={
        (className ?? (icons ? '' : 'tw:mb-lg')) +
        ' ' +
        (icons
          ? ' tw:flex tw:bg-track tw:rounded-group tw:p-0.75 tw:relative tw:flex-none ' +
            flatButtonClasses
          : ' ' + segStyle)
      }
      role="group"
      aria-label={label}
      style={
        icons ? ({ '--idx': Math.max(0, active) } as CSSProperties) : undefined
      }
    >
      {icons && active >= 0 && (
        <i className="tw:absolute tw:w-10 tw:h-10 tw:bg-surface tw:rounded-button tw:shadow-selection tw:[transform:translateX(calc(var(--idx)_*_100%))] tw:[transition:transform_0.18s] tw:motion-reduce:[transition:none]" />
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
              ? 'tw:relative tw:w-10 tw:h-10 tw:min-h-10 tw:text-secondary tw:rounded-button tw:aria-pressed:text-accent tw:focus-visible:-outline-offset-3'
              : segmentButtonClasses +
                ' tw:max-desktop:text-label tw:max-narrow:text-caption'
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

export const segStyle = [
  flatButtonClasses,
  'tw:flex tw:bg-track tw:p-0.75 tw:rounded-group',
].join(' ');

export const segmentButtonClasses =
  'tw:flex-1 tw:text-secondary tw:font-medium tw:min-h-10 tw:rounded-button tw:aria-pressed:bg-surface tw:aria-pressed:text-accent tw:aria-pressed:shadow-selection tw:aria-pressed:font-semibold tw:focus-visible:-outline-offset-3 tw:px-xs';
