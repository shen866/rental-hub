import { clsx } from 'clsx';
import { FieldsDisabled } from './formControl';
import { useContext, type ComponentProps } from 'react';
import { stackClasses } from './layoutStyles';

/**
 * 字段分组。提交期间统一锁定多个输入。
 * 通过 fieldset 的 disabled 控制整组。variant 决定字段间距与排列，className 在默认布局上追加。
 * 复选组可用 compact，只需分组语义或自定义排列时用 plain。
 *
 * @example
 * ```tsx
 * <FieldStack disabled={busy}>{fields}</FieldStack>
 * ```
 */
export function FieldStack({
  variant = 'stack',
  className,
  ...props
}: ComponentProps<'fieldset'> & {
  variant?: 'stack' | 'compact' | 'plain';
}) {
  const layout =
    variant === 'compact'
      ? 'tw:min-w-0 tw:grid tw:gap-sm'
      : variant === 'stack'
        ? stackClasses
        : '';
  const disabled = useContext(FieldsDisabled) || !!props.disabled;
  return (
    <FieldsDisabled value={disabled}>
      <fieldset {...props} className={clsx(layout, className) || undefined} />
    </FieldsDisabled>
  );
}
