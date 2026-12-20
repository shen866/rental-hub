import { useLayoutEffect, useRef, type ReactNode } from 'react';

/** 只有列表自身滚动。测量实际工具栏高度，让分组标题在换行和缩放时仍贴在下方。 */
export function GroupedList({
  filters,
  resetKey,
  children,
}: {
  filters: ReactNode;
  resetKey: string;
  children: ReactNode;
}) {
  const scroll = useRef<HTMLDivElement>(null);
  const tools = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const container = scroll.current;
    const bar = tools.current;
    const measure = () =>
      container.style.setProperty('--tools-height', bar.offsetHeight + 'px');
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(bar);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => scroll.current.scrollTo(0, 0), [resetKey]);
  return (
    <div className="groupedList" ref={scroll}>
      <div className="pinTools" ref={tools}>
        {filters}
      </div>
      {children}
    </div>
  );
}
