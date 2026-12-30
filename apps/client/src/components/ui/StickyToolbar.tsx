import { clsx } from 'clsx';
import type { ComponentProps } from 'react';
import { stickyBackground } from './structureStyles';

const layers = { 2: 'tw:z-2', 4: 'tw:z-4', 5: 'tw:z-5', 6: 'tw:z-6' };

type Props = ComponentProps<'div'> & {
  background?: keyof typeof stickyBackground;
  layer?: keyof typeof layers;
  padded?: boolean;
  belowToolbar?: boolean;
};

/** 默认保留列表搜索区间距，紧凑工具栏可自行指定高度和内边距。 */
export function StickyToolbar({
  background = 'page',
  layer = 4,
  padded = true,
  belowToolbar = false,
  className,
  ...props
}: Props) {
  return (
    <div
      className={clsx(
        stickyBackground[background],
        layers[layer],
        belowToolbar ? 'tw:top-viewbar' : 'tw:top-0',
        padded &&
          'tw:-mt-1.5 tw:pt-1.5 tw:pb-[var(--toolbar-bottom,--spacing(1.5))]',
        className,
      )}
      {...props}
    />
  );
}
