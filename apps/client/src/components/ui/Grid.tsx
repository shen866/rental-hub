import type { ComponentProps } from 'react';

const gaps = {
  sm: 'tw:gap-sm',
  md: 'tw:gap-md',
  lg: 'tw:gap-lg',
  'card-gap': 'tw:gap-card-gap',
};

/**
 * 网格布局。默认按 340px 的卡片宽度自动分列，窄屏缩为单列。
 * columns 传 1 到 4时固定等宽列数，适合成对字段。gap 默认分别为 card-gap 和 md。
 *
 * @example
 * ```tsx
 * <>
 *   <Grid>{cards}</Grid>
 *   <Grid columns={2} gap="sm">{water}{power}</Grid>
 * </>
 * ```
 */
export function Grid({
  columns,
  gap = columns == null ? 'card-gap' : 'md',
  className,

  ...props
}: ComponentProps<'div'> & {
  columns?: 1 | 2 | 3 | 4;
  gap?: keyof typeof gaps;
}) {
  return (
    <div
      data-columns={columns}
      {...props}
      className={[
        'tw:grid',
        columns == null &&
          'tw:grid-cols-[repeat(auto-fit,minmax(min(var(--grid-card-min),100%),1fr))]',
        gap === 'card-gap' && 'tw:content-start tw:[&_article]:items-center',
        columns &&
          [
            'tw:grid-cols-1',
            'tw:grid-cols-2',
            'tw:grid-cols-3',
            'tw:grid-cols-4',
          ][columns - 1],
        gaps[gap],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    />
  );
}
