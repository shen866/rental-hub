import { type ComponentProps } from 'react';
import { surfaceClasses, stackClasses } from './layoutStyles';

/**
 * 内容卡片。将同一条记录的内容和操作组合在一起。
 * 默认使用 article，stack 纵向排列内容，flush 去掉上下内边距。
 *
 * @example
 * ```tsx
 * <Card stack>{summary}{actions}</Card>
 * ```
 */
export function Card({
  as: Root = 'article',
  stack,
  flush,
  children,
  ...props
}: Omit<ComponentProps<'article'>, 'ref'> & {
  as?: 'article' | 'section' | 'div';
  stack?: boolean;
  flush?: boolean;
}) {
  return (
    <Root
      {...props}
      data-drawer-surface=""
      className={[
        surfaceClasses,
        'tw:px-[var(--card-x,var(--card-pad))]',
        stack && stackClasses,
        !flush && 'tw:py-[var(--card-y,var(--card-pad))]',
        props.className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </Root>
  );
}
