import { useEffect, useId, useRef, useState } from 'react';
import type { PointerEvent, ReactNode } from 'react';
import useDashboardPullGesture from './useDashboardPullGesture';
import dashboardDrawerStyles from './DashboardStatisticsDrawer.module.css';

const DRAG_THRESHOLD = 48;
const CLICK_TOLERANCE = 8;

/** 工作台页头兼经营统计抽屉，在文档流中展开并支持下拉及把手操作。 */
export default function DashboardStatisticsDrawer({
  children,
}: {
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const [contentHeight, setContentHeight] = useState(0);
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const gesture = useRef<{
    pointerId: number;
    startY: number;
    delta: number;
  } | null>(null);
  const suppressClick = useRef(false);
  const contentId = useId();

  useDashboardPullGesture({
    contentRef,
    expanded,
    contentHeight,
    setExpanded,
    setDragHeight,
  });

  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const observer = new ResizeObserver(() =>
      setContentHeight(content.getBoundingClientRect().height),
    );
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick.current = false;
    gesture.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      delta: 0,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  /** 将把手位移映射为文档流中的展开高度，并限制拖动范围。 */
  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const active = gesture.current;
    if (!active || active.pointerId !== event.pointerId) return;
    active.delta = event.clientY - active.startY;
    if (Math.abs(active.delta) > CLICK_TOLERANCE) suppressClick.current = true;
    setDragHeight(
      Math.max(
        0,
        Math.min(contentHeight, (expanded ? contentHeight : 0) + active.delta),
      ),
    );
  };
  const handlePointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    const active = gesture.current;
    if (!active || active.pointerId !== event.pointerId) return;
    if (Math.abs(active.delta) >= DRAG_THRESHOLD) setExpanded(active.delta > 0);
    gesture.current = null;
    setDragHeight(null);
  };
  const cancelGesture = () => {
    gesture.current = null;
    setDragHeight(null);
  };

  return (
    <header
      className={dashboardDrawerStyles.dashboardStatisticsDrawer}
      aria-label="经营统计"
    >
      <div
        className={`${dashboardDrawerStyles.dashboardStatisticsBody}${dragHeight !== null ? ` ${dashboardDrawerStyles.isDragging}` : ''}`}
        id={contentId}
        style={{ height: dragHeight ?? (expanded ? contentHeight : 0) }}
        inert={!expanded}
        aria-hidden={!expanded}
      >
        <div
          className={dashboardDrawerStyles.dashboardStatisticsContent}
          ref={contentRef}
        >
          {children}
        </div>
      </div>
      <button
        className={dashboardDrawerStyles.dashboardStatisticsHandle}
        data-dashboard-statistics-handle
        aria-expanded={expanded}
        aria-controls={contentId}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={cancelGesture}
        onLostPointerCapture={cancelGesture}
        onClick={(event) => {
          if (event.detail !== 0 && suppressClick.current) {
            suppressClick.current = false;
            return;
          }
          setExpanded((value) => !value);
        }}
      >
        <span
          className={dashboardDrawerStyles.dashboardStatisticsGrip}
          aria-hidden="true"
        />
        <span>{expanded ? '上推收起经营统计' : '下拉查看经营统计'}</span>
      </button>
    </header>
  );
}
