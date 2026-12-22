import { clsx } from 'clsx';
import { useRef, useState, type RefObject } from 'react';
import { DatePopover } from './DatePopover';
import { Icon } from '../Icon';
import { linkClasses } from '../controlStyles';
import type { Props } from './dates';
/** 可见日期按钮始终挂载，浮层独立锚定到本次点击的按钮。 */
export function DatePicker({
  label,
  disabled,
  value,
  min,
  max,
  withTime,
  today,
  onChange,
  trigger,
  errorId,
  showLabel,
  clearable,
  required,
  presets,
}: Props & {
  trigger: RefObject<HTMLButtonElement | null>;
  errorId?: string;
  showLabel?: boolean;
  clearable?: boolean;
  required?: boolean;
}) {
  const [mode, show] = useState<'' | 'date' | 'time'>('');
  const anchor = useRef<HTMLButtonElement>(null);
  return (
    <>
      <div
        className="tw:font-normal tw:min-w-0 tw:grid tw:gap-1.5 tw:text-label tw:text-secondary"
        role="group"
        aria-label={label}
      >
        {showLabel && <span>{label}</span>}
        <div
          className={clsx(
            'tw:grid tw:gap-sm',
            withTime
              ? 'tw:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]'
              : 'tw:grid-cols-1',
          )}
        >
          {(withTime ? ['date', 'time'] : ['date']).map((v, i) => (
            <button
              className={clsx(
                'tw:justify-between',
                'tw:border tw:border-solid tw:border-divider tw:bg-surface tw:rounded-control',
                'tw:py-0 tw:px-md tw:min-w-0',
                'tw:text-control-size tw:text-text',
                'tw:enabled:hover:border-accent tw:enabled:hover:opacity-100',
                'tw:max-narrow:text-label tw:max-narrow:py-0 tw:max-narrow:px-sm',
              )}
              type="button"
              key={v}
              ref={i ? undefined : trigger}
              aria-expanded={mode === v}
              aria-invalid={!!errorId}
              aria-describedby={errorId}
              aria-description={
                [required ? '必填' : '', value.split('T')[i]]
                  .filter(Boolean)
                  .join(' ') || undefined
              }
              aria-haspopup="dialog"
              aria-label={
                i
                  ? label + '时间'
                  : label.endsWith('日期')
                    ? label
                    : label + '日期'
              }
              disabled={disabled}
              data-schedule-part={v}
              onClick={(e) => {
                anchor.current = e.currentTarget;
                show(i ? 'time' : 'date');
              }}
            >
              <span>
                {value.split('T')[i] || (i ? '选择时间' : '选择日期')}
              </span>
              <Icon
                className="tw:text-accent tw:flex-none"
                name={i ? 'ClockCircle' : 'Calendar'}
                size={18}
              />
            </button>
          ))}
        </div>
        {mode && (
          <DatePopover
            presets={presets}
            label={label}
            value={value}
            today={today}
            min={min}
            max={max}
            withTime={withTime}
            onChange={onChange}
            initial={mode}
            anchor={anchor}
            close={() => show('')}
          />
        )}
      </div>
      {clearable && !required && value && (
        <button
          type="button"
          className={linkClasses}
          disabled={disabled}
          onClick={() => onChange('')}
        >
          清空日期
        </button>
      )}
    </>
  );
}
