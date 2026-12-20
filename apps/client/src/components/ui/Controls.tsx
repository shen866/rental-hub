import {
  useId,
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { Icon, type IconName } from './Icon';

type ButtonProps = Omit<ComponentProps<'button'>, 'className'>;
/** 创建操作统一传 Add，普通命令无需图形。 */
export function Button({
  variant = 'primary',
  icon,
  children,
  ...props
}: ButtonProps & {
  variant?: 'primary' | 'soft' | 'link' | 'option' | 'danger' | 'compactAction';
  icon?: IconName;
}) {
  return (
    <button
      type="button"
      className={variant + (icon ? ' labeledAction' : ' textAction')}
      {...props}
    >
      {icon && <Icon name={icon} size={17} />}
      {variant === 'option' ? children : <span>{children}</span>}
    </button>
  );
}
export function IconButton({
  label,
  icon,
  variant = 'headIcon',
  size,
  ...props
}: ButtonProps & {
  label: string;
  icon: IconName;
  variant?: 'headIcon' | 'round' | 'outlinedIcon' | 'primary';
  size?: number;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={variant + ' iconAction'}
      {...props}
    >
      <Icon name={icon} size={size} />
    </button>
  );
}
export function Badge({ count }: { count?: number }) {
  return count && count > 0 ? (
    <span className="count">{count > 99 ? '99+' : count}</span>
  ) : null;
}
export const tones = [
  'success',
  'warning',
  'error',
  'info',
  'neutral',
  'occupied',
  'vacant',
  'reserved',
  'arrival',
  'maintenance',
  'inactive',
  'income',
  'expense',
  'due',
  'overdue',
  'paid',
  'refund',
  'deposit',
  'void',
] as const;
export function Tag({
  tone,
  children,
}: {
  tone: (typeof tones)[number];
  children: ReactNode;
}) {
  return (
    <span
      className="tag"
      style={{
        color: 'var(--' + tone + '-fg)',
        background: 'var(--' + tone + '-bg)',
      }}
    >
      {children}
    </span>
  );
}
export function Segments<T extends string>({
  disabled = false,
  items,
  value,
  onChange,
  label,
}: {
  disabled?: boolean;
  items: readonly T[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {items.map((item) => (
        <button
          type="button"
          disabled={disabled}
          key={item}
          className={value === item ? 'sel' : ''}
          aria-pressed={value === item}
          onClick={() => onChange(item)}
        >
          {item}
        </button>
      ))}
    </div>
  );
}
export function IconSegments({
  items,
  label,
  index,
  onSelect,
}: {
  items: readonly (readonly [string, IconName, boolean?])[];
  label: string;
  index: number;
  onSelect: (index: number) => void;
}) {
  return (
    <div
      className="slider"
      role="group"
      aria-label={label}
      style={{ '--idx': index } as CSSProperties}
    >
      <i />
      {items.map(([label, name, disabled], i) => (
        <button
          key={label}
          disabled={disabled}
          type="button"
          title={label}
          aria-label={label}
          aria-pressed={index === i}
          onClick={() => onSelect(i)}
        >
          <Icon name={name} size={20} />
        </button>
      ))}
    </div>
  );
}
export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className="billSwitch"
      onClick={() => onChange(!checked)}
    >
      <i />
      {label}
    </button>
  );
}
export function Field({
  label,
  error,
  ...input
}: ComponentProps<'input'> & { label: string; error?: string }) {
  const id = useId();
  return (
    <label className={input.type === 'checkbox' ? 'pick' : undefined}>
      {input.type !== 'checkbox' && label}
      <input
        {...input}
        aria-invalid={!!error}
        aria-describedby={error ? id : undefined}
      />
      {input.type === 'checkbox' && label}
      {error && (
        <small role="alert" id={id}>
          {error}
        </small>
      )}
    </label>
  );
}
export function Steps({
  labels,
  current,
}: {
  labels: readonly string[];
  current: number;
}) {
  return (
    <div className="signSteps">
      {labels.map((z, i) => (
        <span
          key={z}
          className={i <= current ? 'done' : ''}
          aria-current={current === i ? 'step' : undefined}
        >
          {z}
        </span>
      ))}
    </div>
  );
}
export function Info({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="between infoRow">
      <span>{label}</span>
      <b>{children}</b>
    </div>
  );
}
export function ListRow({
  icon,
  title,
  description,
  tail,
  onClick,
}: {
  icon: IconName;
  title: string;
  description?: string;
  tail?: ReactNode;
  onClick: () => void;
}) {
  return (
    <button className="list" type="button" onClick={onClick}>
      <span className="symbol">
        <Icon name={icon} />
      </span>
      <span className="grow">
        <b>{title}</b>
        {description && <small>{description}</small>}
      </span>
      <span className="tail">{tail}</span>
      <span className="arrow">
        <Icon name="Right" size={15} />
      </span>
    </button>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="emptyState">
      <Icon name="Folder" size={28} />
      {children}
    </div>
  );
}
export function Footer({
  error,
  children,
}: {
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="entryFoot">
      {error && <p role="alert">{error}</p>}
      {children}
    </div>
  );
}
