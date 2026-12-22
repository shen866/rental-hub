import { useState, useRef, useContext, useId } from 'react';
import type { Option } from './ChoiceList';
import {
  backingClasses,
  panelClasses,
  useValidation,
  FieldChange,
} from '../formControl';
import { SearchableListbox } from './SearchableListbox';
/** 选项只来自 options，受控值由父级更新，原生控件负责校验与 FormData。 */
export function Choice({
  options,
  value: controlled,
  defaultValue,
  onChange,
  name,
  required,
  disabled,
  label,
  ...layout
}: {
  options: readonly Option[];
  name?: string;
  required?: boolean;
  disabled?: boolean;
  label: string;
  compact?: boolean;
  autoWidth?: boolean;
} & (
  | { value: string; onChange: (value: string) => void; defaultValue?: never }
  | { value?: never; defaultValue?: string; onChange?: (value: string) => void }
)) {
  const notify = useContext(FieldChange);
  const [local, setLocal] = useState(defaultValue);
  const anchor = useRef<HTMLButtonElement>(null);
  const id = useId();
  const { error, handlers, clear } = useValidation(anchor);
  const candidate = controlled ?? local;
  const value = options.some((o) => o.value === candidate)
    ? candidate
    : controlled !== undefined
      ? ''
      : (options.find((o) => !o.disabled)?.value ?? '');
  function change(next: string) {
    clear();
    if (controlled === undefined) setLocal(next);
    onChange?.(next);
    notify?.();
  }
  const trigger = (
    <SearchableListbox
      {...layout}
      anchor={anchor}
      errorId={error ? id : undefined}
      label={label}
      options={options}
      value={value}
      onChange={change}
      required={required}
      disabled={disabled}
    />
  );
  if (!name && !required) return trigger;
  return (
    <div className={panelClasses}>
      <select
        {...handlers}
        name={name}
        required={required}
        disabled={disabled}
        aria-label={label}
        tabIndex={-1}
        aria-hidden
        className={backingClasses}
        value={value}
        onChange={(e) => change(e.target.value)}
      >
        {!value && !options.some((o) => !o.value) && (
          <option value="" disabled />
        )}
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
      {trigger}
      {error && (
        <small id={id} role="alert">
          {error}
        </small>
      )}
    </div>
  );
}
