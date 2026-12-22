import { useRef, useState, useContext, useId } from 'react';
import { today as localToday } from '../../../lib/today';
import { DatePicker } from './DatePicker';
import { type Props } from './dates';
import {
  backingClasses,
  FieldChange,
  panelClasses,
  useValidation,
} from '../formControl';

/**
 * 日期选择。value 用于受控输入，defaultValue 设置表单初值。
 * today 提供日历基准，min 和 max 限定范围，withTime 开启时间选择。
 * today 默认使用本地日期。name 和 required 支持原生表单，showLabel 显示标题。
 * 选填日期可清空，clearable={false} 可隐藏清空按钮。
 *
 * @example
 * ```tsx
 * <DateField label="起租日" today={today} value={start} onChange={setStart} />
 * ```
 */
export function DateField({
  label,
  name,
  disabled,
  min,
  max,
  withTime,
  presets,
  today = localToday(),
  value: controlled,
  defaultValue = '',
  onChange,
  required,
  showLabel,
  clearable = true,
}: Omit<Props, 'today' | 'value' | 'onChange'> & {
  name?: string;
  today?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  required?: boolean;
  showLabel?: boolean;
  clearable?: boolean;
}) {
  const notify = useContext(FieldChange);
  const id = useId();
  const [local, set] = useState(defaultValue);
  const value = controlled ?? local;
  const trigger = useRef<HTMLButtonElement>(null);
  const { error, handlers, touch } = useValidation(trigger);

  function change(next: string) {
    if (next === value) return;
    touch();
    if (controlled === undefined) set(next);
    onChange?.(next);
    notify?.();
  }

  return (
    <div className={panelClasses}>
      <input
        {...handlers}
        type={withTime ? 'datetime-local' : 'date'}
        name={name}
        min={min}
        max={max}
        required={required}
        disabled={disabled}
        aria-label={label}
        tabIndex={-1}
        aria-hidden
        className={backingClasses}
        value={value}
        onChange={(e) => change(e.target.value)}
      />
      <DatePicker
        {...{
          label,
          disabled,
          value,
          min,
          max,
          withTime,
          today,
          showLabel,
          clearable,
          required,
          presets,
        }}
        trigger={trigger}
        errorId={error ? id : undefined}
        onChange={change}
      />
      {error && (
        <small id={id} role="alert">
          {error}
        </small>
      )}
    </div>
  );
}
