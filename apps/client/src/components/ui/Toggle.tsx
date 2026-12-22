/**
 * 开关。切换仅看空置等即时条件。
 * checked 由父级维护，onChange 接收布尔值。
 *
 * @example
 * ```tsx
 * <Toggle label="仅看空置" checked={vacant} onChange={setVacant} />
 * ```
 */
export function Toggle({
  checked,
  disabled,
  describedBy,
  onChange,
  label,
  className,
}: {
  disabled?: boolean;
  describedBy?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      disabled={disabled}
      aria-describedby={describedBy}
      aria-checked={checked}
      className={
        'tw:group tw:min-h-hit tw:gap-xs tw:text-text tw:font-normal ' +
        (className ?? '')
      }
      onClick={() => onChange(!checked)}
    >
      <i className="tw:w-8.5 tw:h-5.25 tw:rounded-xl tw:bg-track tw:flex tw:items-center tw:p-0.5 tw:mr-xs tw:after:[content:''] tw:after:w-4.25 tw:after:h-4.25 tw:after:rounded-full tw:after:bg-inverse tw:after:shadow-toggle tw:group-aria-checked:bg-accent tw:group-aria-checked:after:[transform:translateX(--spacing(3.25))]" />
      {label}
    </button>
  );
}
