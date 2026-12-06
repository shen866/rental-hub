import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import useDesktopLayout from '../hooks/useDesktopLayout';

const trackInset = 4;
const minimumThumbLength = 24;

/** 根据可见轨道和实际滚动范围定位指示器，触及两端时与轨道端点对齐。 */
function thumbPosition(
  track: number,
  viewport: number,
  content: number,
  offset: number,
) {
  const available = track - 2 * trackInset;
  if (content <= viewport || available <= 0) return;
  const length = Math.min(
    available,
    Math.max(minimumThumbLength, (available * viewport) / content),
  );
  const progress = Math.min(1, Math.max(0, offset / (content - viewport)));
  return { length, start: trackInset + progress * (available - length) };
}

/**
 * 在移动端滚动期间显示当前容器的临时位置指示，覆盖正文和挂载到 body 的弹层。
 * 在路由根部挂载一次即可覆盖各页面。桌面使用浏览器提供的滚动显示。
 */
export default function MobileScrollIndicator() {
  const { key } = useLocation();
  const desktop = useDesktopLayout();
  const verticalRef = useRef<HTMLDivElement>(null);
  const horizontalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const vertical = verticalRef.current;
    const horizontal = horizontalRef.current;
    if (desktop || !vertical || !horizontal) return;
    let timeout: number;

    function hide() {
      vertical?.removeAttribute('data-visible');
      horizontal?.removeAttribute('data-visible');
    }

    /** 使用滚动容器与视口相交的区域作为轨道，使指示器保持在屏内。 */
    function showPosition(event: Event) {
      const page = event.target === document;
      const target = page ? document.scrollingElement : event.target;
      if (!(target instanceof HTMLElement) || !vertical || !horizontal) return;
      const rect = target.getBoundingClientRect();
      const x = page ? 0 : rect.left + target.clientLeft;
      const y = page ? 0 : rect.top + target.clientTop;
      const left = Math.max(0, x);
      const top = Math.max(0, y);
      const right = Math.min(innerWidth, x + target.clientWidth);
      const bottom = Math.min(innerHeight, y + target.clientHeight);
      hide();
      window.clearTimeout(timeout);
      if (right <= left || bottom <= top) return;

      const verticalPosition = thumbPosition(
        bottom - top,
        target.clientHeight,
        target.scrollHeight,
        target.scrollTop,
      );
      const horizontalPosition = thumbPosition(
        right - left,
        target.clientWidth,
        target.scrollWidth,
        target.scrollLeft,
      );
      if (verticalPosition) {
        vertical.style.height = verticalPosition.length + 'px';
        vertical.style.transform = `translate3d(${right - 5}px, ${top + verticalPosition.start}px, 0)`;
        vertical.dataset.visible = 'true';
      }
      if (horizontalPosition) {
        horizontal.style.width = horizontalPosition.length + 'px';
        horizontal.style.transform = `translate3d(${left + horizontalPosition.start}px, ${bottom - 5}px, 0)`;
        horizontal.dataset.visible = 'true';
      }
      timeout = window.setTimeout(hide, 650);
    }

    document.addEventListener('scroll', showPosition, {
      capture: true,
      passive: true,
    });
    window.addEventListener('resize', hide);
    return () => {
      document.removeEventListener('scroll', showPosition, true);
      window.removeEventListener('resize', hide);
      window.clearTimeout(timeout);
      hide();
    };
  }, [desktop, key]);

  if (desktop) return null;
  return (
    <div
      className="fixed inset-0 z-10000 overflow-clip pointer-events-none [&_[data-visible]]:opacity-100 [&_[data-visible]]:transition-none"
      aria-hidden="true"
    >
      <div
        ref={verticalRef}
        className="absolute top-0 left-0 rounded-[999px]
          [background:light-dark(rgb(57_64_72_/_58%),rgb(229_233_240_/_62%))] opacity-0
          [transition:opacity_160ms_ease-out] w-0.75 motion-reduce:transition-none"
      />
      <div
        ref={horizontalRef}
        className="absolute top-0 left-0 rounded-[999px]
          [background:light-dark(rgb(57_64_72_/_58%),rgb(229_233_240_/_62%))] opacity-0
          [transition:opacity_160ms_ease-out] h-0.75 motion-reduce:transition-none"
      />
    </div>
  );
}
