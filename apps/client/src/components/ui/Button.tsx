import { clsx } from 'clsx';
import { StepInvalid, FooterForm } from './formControl';
import { useContext, type ComponentProps, type ReactNode } from 'react';
import {
  headerIconClasses,
  linkClasses,
  optionClasses,
  primaryClasses,
  softButtonClasses,
} from './controlStyles';
import { type IconName, Icon } from './Icon';

const buttonStyles = {
  plain: '',
  primary: clsx(
    primaryClasses,
    'tw:min-h-10.5 tw:rounded-control tw:px-lg tw:py-0 tw:font-[550]',
  ),
  soft: softButtonClasses,
  link: linkClasses,
  option: optionClasses,
  round: clsx(
    'tw:hover:opacity-100',
    'tw:w-[var(--round-size,var(--hit))]',
    'tw:flex-none',
    'tw:rounded-full tw:bg-page',
    'tw:[&_svg]:flex-none',
  ),
  headIcon: headerIconClasses,
  outlinedIcon: clsx(
    'tw:w-hit tw:min-h-hit tw:p-0',
    'tw:flex-none',
    'tw:text-accent',
    'tw:border tw:border-solid tw:border-[color-mix(in_srgb,var(--accent)_36%,transparent)]',
    'tw:bg-surface tw:rounded-[var(--icon-radius,var(--radius-xl,0.75rem))]',
  ),
};
type ButtonProps = ComponentProps<'button'> & {
  appearance?: keyof typeof buttonStyles;
  tone?: 'default' | 'danger' | 'success';
  size?: 'regular' | 'compact';
  iconSize?: number;
} & (
    | { label: string; icon: IconName; children?: never }
    | { label?: never; icon?: IconName; children: ReactNode }
  );
/**
 * 操作与图标按钮。提交、创建、返回或关闭。
 * 有文字时传 children，可同时传 icon。纯图标模式必须传 icon 和 label，后者作为可访问名称。复合内容用 plain 保留子元素布局。默认 type 为 button，提交时显式设置 submit。
 *
 * @example
 * ```tsx
 * <>
 *   <Button icon="Add" onClick={addRoom}>新增房间</Button>
 *   <Button appearance="headIcon" icon="Left" label="返回" onClick={back} />
 * </>
 * ```
 */
export function Button(props: ButtonProps) {
  const {
    label,
    icon,
    iconSize,
    appearance = 'primary',
    tone = 'default',
    size = 'regular',
    children,
    className,
    ...button
  } = props;
  const footerForm = useContext(FooterForm);
  const invalid = useContext(StepInvalid);
  const iconOnly = label !== undefined;
  const style = clsx(
    buttonStyles[appearance],
    iconOnly
      ? 'tw:inline-flex tw:items-center tw:justify-center tw:shrink-0 tw:[&_svg]:block'
      : appearance !== 'plain' && 'tw:leading-[1.3]',
    !iconOnly &&
      icon &&
      appearance !== 'plain' &&
      'tw:gap-1.25 tw:whitespace-nowrap',
    size === 'compact' &&
      'tw:data-[size=compact]:min-h-9 tw:data-[size=compact]:px-sm',
    tone === 'danger' &&
      'tw:data-[button-tone=danger]:text-error-fg tw:data-[button-tone=danger]:bg-error-bg',
    tone === 'success' &&
      'tw:data-[button-tone=success]:text-success-fg tw:data-[button-tone=success]:bg-success-bg',
    className,
  );
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      data-primary={appearance === 'primary' || undefined}
      data-size={size}
      data-button-tone={tone === 'default' ? undefined : tone}
      className={style}
      form={footerForm}
      {...button}
      disabled={button.disabled || (button.type === 'submit' && invalid)}
    >
      {icon && (
        <Icon name={icon} size={iconSize ?? (iconOnly ? undefined : 17)} />
      )}
      {!iconOnly &&
        (appearance === 'plain' || appearance === 'option' ? (
          children
        ) : (
          <span>{children}</span>
        ))}
    </button>
  );
}
