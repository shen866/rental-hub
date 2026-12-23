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
  titleControl,
  sections,
  actions,
  children,
}: {
  title: string;
  titleControl?: ReactNode;
  sections?: ReactNode;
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
          className="primary-page-inner page-header-row min-h-13"
          data-centered={compact || undefined}
        >
          {identity?.back}
          <h1
            aria-label={title}
            title={title}
            className="min-w-0 truncate leading-ui-display font-semibold"
          >
            {identity?.label ? (
              <button
                type="button"
                onClick={identity.inspect}
                aria-label={title + '，核对当前公寓'}
                className="block w-full p-0 bg-transparent border-0 text-ink text-center"
              >
                <span className="block truncate">{title}</span>
                <span className="block mt-0.5 text-ui-meta text-muted font-normal">
                  {identity.label}
                </span>
              </button>
            ) : (
              titleControl || title
            )}
          </h1>
          {(actions || identity?.menu) && (
            <div className="page-header-actions">
              {actions}
              {identity?.menu}
            </div>
          )}
        </div>
      </header>
      <div className="primary-page-inner page-sections pt-(--section-gap)">
        {sections}
        {children}
      </div>
    </div>
  );
}
