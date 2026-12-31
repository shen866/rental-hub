import { clsx } from 'clsx';
import type { ComponentProps, ReactNode } from 'react';
import { cardClasses, summaryClasses } from './layoutStyles';

const titles = {
  default: summaryClasses,
  plain: '',
  compact: 'tw:font-semibold tw:mb-sm',
};

/**
 * 折叠区。summary 接收文字或动态标题，summaryVariant 调整标题样式。
 * card 启用卡片外观，open 和 onToggle 沿用原生 details 行为。
 *
 * @example
 * ```tsx
 * <Disclosure card summary="费用明细" summaryVariant="compact">{details}</Disclosure>
 * ```
 */
export function Disclosure({
  summary,
  summaryVariant = 'default',
  card,
  children,
  className,
  ...props
}: ComponentProps<'details'> & {
  summary: ReactNode;
  summaryVariant?: keyof typeof titles;
  card?: boolean;
}) {
  return (
    <details
      {...props}
      data-drawer-surface={card ? '' : undefined}
      className={clsx(card && cardClasses, className)}
    >
      <summary className={titles[summaryVariant]}>{summary}</summary>
      {children}
    </details>
  );
}
