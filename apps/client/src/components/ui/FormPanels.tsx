import { useLayoutEffect, useRef, useState, type ComponentProps } from 'react';
import { Choice } from './Overlay';
import { DateField } from './DateField';
import { today } from '../../lib/today';

type Title = { fieldTitle: string };
type Control = HTMLInputElement | HTMLSelectElement;
/** 保留表单原有的校验、FormData 和受控变更事件，面板仅负责选择。 */
function commit(field: Control, value: string) {
  if (field.value === value) return;
  if (field instanceof HTMLInputElement) {
    // 通过浏览器的 setter 写入，确保 React 能识别这次输入。
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    ).set.call(field, value);
  } else field.value = value;
  field.dispatchEvent(new Event('change', { bubbles: true }));
}
function useValidation() {
  const [error, set] = useState('');
  return {
    error,
    handlers: {
      onInvalid(e: React.InvalidEvent<Control>) {
        e.preventDefault();
        set(e.currentTarget.validationMessage);
        if (e.currentTarget.form?.querySelector(':invalid') === e.currentTarget)
          e.currentTarget.parentElement?.querySelector('button')?.focus();
      },
      onInput: () => set(''),
    },
    clear: () => set(''),
  };
}
/** 动态选项的初值、禁用项和默认选择均由同一个表单字段提供。 */
export function FormChoice({
  fieldTitle,
  onChange,
  ...props
}: Title & ComponentProps<'select'>) {
  const ref = useRef<HTMLSelectElement>(null);
  const [options, set] = useState<
    { value: string; label: string; disabled: boolean }[]
  >([]);
  const [value, choose] = useState('');
  const { error, handlers, clear } = useValidation();
  useLayoutEffect(() => {
    const el = ref.current;
    set(
      Array.from(el.options, (o) => ({
        label: o.label,
        value: o.value,
        disabled: o.disabled,
      })),
    );
    choose(el.value);
  }, [props.children, props.value]);
  return (
    <div className="panelField">
      <select
        {...props}
        {...handlers}
        aria-label={fieldTitle}
        ref={ref}
        tabIndex={-1}
        aria-hidden
        className="formBacking"
        onChange={(e) => {
          clear();
          choose(e.target.value);
          onChange?.(e);
        }}
      />
      <Choice
        label={fieldTitle}
        value={value}
        options={options}
        disabled={props.disabled || !options.length}
        onChange={(v) => commit(ref.current, v)}
      />
      {error && <small role="alert">{error}</small>}
    </div>
  );
}
/** 日期与时间共用一次确认，选填日期可以清空。 */
export function FormDate({
  fieldTitle,
  onChange,
  ...props
}: Title & ComponentProps<'input'>) {
  const ref = useRef<HTMLInputElement>(null);
  const [raw, set] = useState(String(props.defaultValue ?? ''));
  const value = String(props.value ?? raw);
  const { error, handlers, clear } = useValidation();
  return (
    <div className="panelField">
      <input
        {...props}
        {...handlers}
        ref={ref}
        aria-label={fieldTitle}
        tabIndex={-1}
        aria-hidden
        className="formBacking"
        onChange={(e) => {
          clear();
          set(e.target.value);
          onChange?.(e);
        }}
      />
      <DateField
        label={fieldTitle}
        value={value}
        today={today()}
        min={props.min?.toString()}
        max={props.max?.toString()}
        withTime={props.type === 'datetime-local'}
        disabled={props.disabled}
        onChange={(v) => commit(ref.current, v)}
      />
      {!props.required && value && (
        <button
          type="button"
          className="link"
          disabled={props.disabled}
          onClick={() => commit(ref.current, '')}
        >
          清空日期
        </button>
      )}
      {error && <small role="alert">{error}</small>}
    </div>
  );
}
