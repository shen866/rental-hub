import { clsx } from 'clsx';
import type { ReactNode } from 'react';
import type { Tone } from './roomMatrix';

/** 房间详情和图例共用房态标签。 */
export function RoomStatusTag({
  tone,
  children,
}: {
  tone: Tone;
  children: ReactNode;
}) {
  return (
    <span
      data-tone={tone}
      className={clsx(
        'tw:inline-block tw:shrink-0',
        'tw:whitespace-nowrap tw:text-(color:--solid) tw:font-semibold tw:leading-[1.4]',
        'tw:rounded-tag tw:bg-(--tone)',
        'tw:py-0.5 tw:px-[var(--legend-pad,--spacing(1.5))]',
        'tw:max-phone:px-[var(--legend-pad,var(--xs))]',
      )}
    >
      {children}
    </span>
  );
}
