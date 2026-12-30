import { clsx } from 'clsx';
import styles from './Toggle.module.css';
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
      className={clsx(
        styles.switch,
        'tw:min-h-hit tw:gap-xs tw:text-text tw:font-normal',
        className,
      )}
      onClick={() => onChange(!checked)}
    >
      <i
        className={clsx(
          'tw:w-8.5 tw:h-5.25 tw:p-0.5 tw:mr-xs',
          'tw:rounded-xl tw:bg-track',
          'tw:flex tw:items-center',
          styles.track,
        )}
      />
      {label}
    </button>
  );
}
