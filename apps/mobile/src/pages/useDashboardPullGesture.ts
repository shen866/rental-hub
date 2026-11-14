import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

const PULL_THRESHOLD = 48;
const WHEEL_GESTURE_GAP = 180;
const WHEEL_LINE_HEIGHT = 16;
const DRAWER_SETTLE_TIME = 600;

/** 在工作台顶部接管继续下拉的手势，向下浏览时收起统计。 */
export default function useDashboardPullGesture({
  contentRef,
  expanded,
  contentHeight,
  setExpanded,
  setDragHeight,
}: {
  contentRef: RefObject<HTMLDivElement | null>;
  expanded: boolean;
  contentHeight: number;
  setExpanded: (value: boolean) => void;
  setDragHeight: (value: number | null) => void;
}) {
  const settlingUntil = useRef(0);

  useEffect(() => {
    const page = contentRef.current?.closest<HTMLElement>('.dashboard-page');
    if (!page) return;
    let startY: number | null = null;
    let distance = 0;
    let pulling = false;
    let wheelDistance = 0;
    let lastWheelTime = 0;
    let wheelHandled = false;

    /** 统计内部还有可滚动内容时，优先保持内部滚动。 */
    const canScrollStatistics = (target: EventTarget | null, delta: number) => {
      const content = contentRef.current;
      return (
        expanded &&
        target instanceof Node &&
        content?.contains(target) &&
        (delta > 0
          ? content.scrollTop + content.clientHeight < content.scrollHeight - 1
          : content.scrollTop > 0)
      );
    };
    /** 连续滚轮事件合为一次手势，避免惯性滚动重复开关抽屉。 */
    const handleWheel = (event: WheelEvent) => {
      if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY))
        return;
      const now = performance.now();
      if (now < settlingUntil.current) {
        event.preventDefault();
        return;
      }
      if (now - lastWheelTime > WHEEL_GESTURE_GAP) {
        wheelDistance = 0;
        wheelHandled = false;
      }
      lastWheelTime = now;
      if (wheelHandled || canScrollStatistics(event.target, event.deltaY))
        return;
      if (expanded && event.deltaY > 0) {
        event.preventDefault();
        settlingUntil.current = now + DRAWER_SETTLE_TIME;
        setExpanded(false);
        wheelHandled = true;
        return;
      }
      if (expanded || window.scrollY > 0 || event.deltaY >= 0) {
        wheelDistance = 0;
        return;
      }
      event.preventDefault();
      wheelDistance +=
        Math.abs(event.deltaY) *
        (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? WHEEL_LINE_HEIGHT : 1);
      if (wheelDistance >= PULL_THRESHOLD) {
        settlingUntil.current = now + DRAWER_SETTLE_TIME;
        setExpanded(true);
        wheelHandled = true;
      }
    };
    /** 记录页面触摸起点，把手继续使用独立的指针拖动。 */
    const handleTouchStart = (event: TouchEvent) => {
      if (
        event.touches.length !== 1 ||
        (event.target instanceof Element &&
          event.target.closest('.dashboard-statistics-handle'))
      )
        return;
      startY = event.touches[0].clientY;
      distance = 0;
      pulling = false;
    };
    /** 到达页面顶部后，将剩余下拉位移用于整体展开统计。 */
    const handleTouchMove = (event: TouchEvent) => {
      if (performance.now() < settlingUntil.current) {
        event.preventDefault();
        return;
      }
      if (startY === null || event.touches.length !== 1) return;
      const currentY = event.touches[0].clientY;
      const delta = currentY - startY;
      if (canScrollStatistics(event.target, -delta)) {
        startY = currentY;
        return;
      }
      if (expanded && delta < 0) event.preventDefault();
      if (expanded && delta < -PULL_THRESHOLD) {
        settlingUntil.current = performance.now() + DRAWER_SETTLE_TIME;
        setExpanded(false);
        startY = null;
        return;
      }
      if (expanded) return;
      if (window.scrollY > 0 || delta < 0) {
        startY = currentY;
        return;
      }
      event.preventDefault();
      pulling = true;
      distance = delta;
      setDragHeight(Math.min(contentHeight, distance));
    };
    const finishTouch = () => {
      if (pulling) {
        settlingUntil.current = performance.now() + DRAWER_SETTLE_TIME;
        setExpanded(distance >= PULL_THRESHOLD);
      }
      setDragHeight(null);
      startY = null;
      pulling = false;
    };
    const cancelTouch = () => {
      distance = 0;
      finishTouch();
    };
    page.addEventListener('wheel', handleWheel, { passive: false });
    page.addEventListener('touchstart', handleTouchStart, { passive: true });
    page.addEventListener('touchmove', handleTouchMove, { passive: false });
    page.addEventListener('touchend', finishTouch);
    page.addEventListener('touchcancel', cancelTouch);
    return () => {
      page.removeEventListener('wheel', handleWheel);
      page.removeEventListener('touchstart', handleTouchStart);
      page.removeEventListener('touchmove', handleTouchMove);
      page.removeEventListener('touchend', finishTouch);
      page.removeEventListener('touchcancel', cancelTouch);
    };
  }, [contentRef, expanded, contentHeight, setExpanded, setDragHeight]);
}
