import { useEffect, useState, type RefObject } from 'react';

/** 判断内容是否已完全滚过吸顶标题栏的底缘。 */
export function useScrolledPastHeader(
  headerRef: RefObject<HTMLElement | null>,
  contentRef: RefObject<HTMLElement | null>,
  enabled = true,
  scrollRef?: RefObject<HTMLElement | null>,
) {
  const [scrolledPast, setScrolledPast] = useState(false);

  useEffect(() => {
    const header = headerRef.current;
    const content = contentRef.current;
    if (!enabled || !header || !content) return;

    let observer: IntersectionObserver | undefined;
    const resize = new ResizeObserver(() => {
      observer?.disconnect();
      const height = header.getBoundingClientRect().height;
      observer = new IntersectionObserver(
        ([entry]) => {
          setScrolledPast(
            !entry.isIntersecting &&
              entry.boundingClientRect.bottom <=
                (entry.rootBounds?.top ??
                  header.getBoundingClientRect().bottom),
          );
        },
        {
          root: scrollRef?.current,
          rootMargin: scrollRef?.current
            ? undefined
            : `-${height}px 0px 0px 0px`,
        },
      );
      observer.observe(content);
    });
    resize.observe(header, { box: 'border-box' });
    return () => {
      resize.disconnect();
      observer?.disconnect();
    };
  }, [headerRef, contentRef, enabled, scrollRef]);

  return enabled && scrolledPast;
}
