import {
  useId,
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { Icon, type IconName } from '../Icon';

type ButtonProps = Omit<ComponentProps<'button'>, 'className'>;
/** 创建操作统一传 Add，普通命令无需图形。 */
export function Button({
  variant = 'primary',
  icon,
  children,
  ...props
}: ButtonProps & { variant?: 'primary' | 'soft' | 'link'; icon?: IconName }) {
  return (
    <button
      type="button"
      className={variant + (icon ? ' labeledAction' : ' textAction')}
      {...props}
    >
      {icon && <Icon name={icon} size={17} />}
      <span>{children}</span>
    </button>
  );
}
/** 纯图标控件始终提供可访问名称与悬停提示。 */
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
/** 状态用语义前景与背景配对，文字由调用处指定。 */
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
/** 单选分段不提交所在表单。 */
export function Segments<T extends string>({
  items,
  value,
  onChange,
  label,
}: {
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
const views = [
  ['速览', 'Grid'],
  ['日历', 'Calendar'],
  ['列表', 'UnorderedList'],
] as const;
/** 固定按速览、日历、列表的顺序定位滑块。 */
export function ViewSwitch({
  index,
  onSelect,
}: {
  index: number;
  onSelect: (index: number) => void;
}) {
  return (
    <div className="slider" style={{ '--idx': index } as CSSProperties}>
      <i />
      {views.map(([label, name], i) => (
        <button
          key={name}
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
/** 即时筛选开关通过 aria-checked 暴露状态。 */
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
/** 错误说明与输入框绑定，复选项的文字放在控件右侧。 */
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
/** 当前步骤由表单管理，回退时不重置草稿。 */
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
/** 只读键值行，右侧允许长金额换行。 */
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
/** 仅可进入下一层的列表行提供箭头。 */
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
/** 操作贴底，错误紧邻提交按钮。 */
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
