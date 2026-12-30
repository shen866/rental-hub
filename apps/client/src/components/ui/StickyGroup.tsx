import { clsx } from 'clsx';
import type { ComponentProps, ReactNode, Ref } from 'react';
import { betweenClasses } from './layoutStyles';
import { stickyBackground } from './structureStyles';
import styles from './StickyGroup.module.css';

type Props = Omit<ComponentProps<'section'>, 'title' | 'ref'> & {
  ref?: Ref<HTMLElement>;
  children: ReactNode;
  layout?: 'flow' | 'grid';
  headingClassName?: string;
  sticky?: boolean;
  background?: keyof typeof stickyBackground;
} & (
    | { title: ReactNode; count?: ReactNode; header?: never }
    | { header: ReactNode; title?: never; count?: never }
  );

/** 流式分组共享滚动范围。多列网格保留独立定位锚点，行距使用 lg。 */
export function StickyGroup({
  layout = 'flow',
  sticky = true,
  background = 'page',
  title,
  count,
  header,
  headingClassName,
  className,
  children,
  ...section
}: Props) {
  return (
    <section
      {...section}
      className={clsx(
        layout === 'grid' ? styles.group : 'tw:contents',
        className,
      )}
    >
      <div
        className={clsx(
          sticky && [
            stickyBackground[background],
            'tw:top-[var(--group-top,0)]',
          ],
          header == null && [
            betweenClasses,
            'tw:z-2 tw:min-h-submit tw:px-xs',
            'tw:[&_button]:text-left tw:[&_button]:wrap-anywhere',
          ],
          headingClassName,
        )}
      >
        {header ?? (
          <>
            <h3 className="tw:text-row-title tw:leading-[1.4] tw:font-semibold">
              {title}
            </h3>
            {count != null && <small className="tw:flex-none">{count}</small>}
          </>
        )}
      </div>
      {children}
    </section>
  );
}
