import { clsx } from 'clsx';
import type { ComponentProps } from 'react';
import styles from './Flex.module.css';

const spacing = {
  xs: 'tw:gap-xs',
  sm: 'tw:gap-sm',
  md: 'tw:gap-md',
  lg: 'tw:gap-lg',
  xl: 'tw:gap-xl',
  'card-gap': 'tw:gap-card-gap',
};
const distribution = {
  'flex-start': 'tw:justify-start',
  'space-between': 'tw:justify-between',
  center: 'tw:justify-center',
};
const alignment = {
  'flex-start': 'tw:items-start',
  center: 'tw:items-center',
  'flex-end': 'tw:items-end',
};
type FlexProps = ComponentProps<'div'> & {
  direction?: 'column' | 'row';
  justify?: keyof typeof distribution;
  align?: keyof typeof alignment;
  gap?: keyof typeof spacing;
  wrap?: boolean;
};
/** 使用语义间距，断点布局由 className 补充。 */
export function Flex({
  direction,
  justify,
  align,
  gap,
  wrap,
  className,
  ...props
}: FlexProps) {
  return (
    <div
      {...props}
      className={clsx(
        'tw:flex tw:min-w-0 tw:when-hidden:hidden',
        direction === 'column' && ['tw:flex-col', styles.column],
        justify && distribution[justify],
        align && alignment[align],
        gap && spacing[gap],
        wrap && 'tw:flex-wrap',
        className,
      )}
    />
  );
}
