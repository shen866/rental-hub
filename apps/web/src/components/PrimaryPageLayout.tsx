import {
  useLayoutEffect,
  useContext,
  useRef,
  type CSSProperties,
  type ReactNode,
} from 'react';

import { PageIdentity } from './PageIdentity';
const collapseDistancePx = 32;

/**
 * 为一级路由提供随文档滚动收起的通栏标题，标题和正文共用内容边距。
 * title 接收页名，actions 接收标题右侧的可选摘要或操作，children 接收页面正文。
 */
export default function PrimaryPageLayout({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const identity = useContext(PageIdentity);
  const headerRef = useRef<HTMLElement>(null);
  const compact = !!identity?.back;

  useLayoutEffect(() => {
    if (compact) return;
    const header = headerRef.current;
    if (!header) return;
    function syncCollapseProgress() {
      const progress = Math.min(
        1,
        Math.max(0, window.scrollY / collapseDistancePx),
      );
      header?.style.setProperty('--collapse-progress', String(progress));
    }
    syncCollapseProgress();
    window.addEventListener('scroll', syncCollapseProgress, { passive: true });
    return () => window.removeEventListener('scroll', syncCollapseProgress);
  }, [compact]);

  return (
    <div data-module-page="">
      <header
        ref={headerRef}
        className={compact ? 'apartment-page-header' : 'primary-page-header'}
        style={
          { '--collapse-distance': `${collapseDistancePx}px` } as CSSProperties
        }
      >
        <div
          className={
            'primary-page-inner min-h-13 items-center ' +
            (identity?.centered
              ? 'grid grid-cols-[44px_minmax(0,1fr)_44px] gap-1'
              : 'flex justify-between ' + (compact ? 'gap-1' : 'gap-3'))
          }
        >
          {identity?.back}
          <h1
            aria-label={title}
            className={
              'min-w-0 whitespace-nowrap leading-ui-display font-semibold' +
              (identity?.centered
                ? ' text-center truncate'
                : compact
                  ? ' flex-1'
                  : '')
            }
          >
            {identity?.label ? (
              <button
                type="button"
                onClick={identity.inspect}
                aria-label={title + '，核对当前公寓'}
                className="block max-w-full p-0 bg-transparent border-0 text-ink text-left"
              >
                <span>{title}</span>
                <span className="block mt-0.5 text-ui-meta text-muted font-normal">
                  {identity.label}
                </span>
              </button>
            ) : (
              title
            )}
          </h1>
          {actions}
          {identity?.menu}
        </div>
      </header>
      <div className="primary-page-inner page-sections pt-(--section-gap)">
        {children}
      </div>
    </div>
  );
}
