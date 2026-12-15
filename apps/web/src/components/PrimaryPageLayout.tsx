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

  useLayoutEffect(() => {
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
  }, []);

  return (
    <div data-module-page="">
      <header
        ref={headerRef}
        className="primary-page-header"
        style={
          { '--collapse-distance': `${collapseDistancePx}px` } as CSSProperties
        }
      >
        <div className="primary-page-inner flex min-h-13 items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="whitespace-nowrap leading-ui-display font-semibold">
              {title}
            </h1>
            {identity?.action}
          </div>
          {actions}
        </div>
      </header>
      <div className="primary-page-inner page-sections pt-(--section-gap)">
        {children}
      </div>
    </div>
  );
}
