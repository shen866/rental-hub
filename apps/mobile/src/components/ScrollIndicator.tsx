import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import styles from './ScrollIndicator.module.css';

/** 在当前纵向滚动区域右侧显示位置，滚动停止后自动淡出。 */
export default function ScrollIndicator() {
  const ref = useRef<HTMLDivElement>(null);
  const { key } = useLocation();
  useEffect(() => {
    const thumb = ref.current;
    if (!thumb) return;
    let timeout: number;

    /** 使用实际滚动元素的可见高度计算滑块，兼容挂载到 body 的弹窗。 */
    function showPosition(event: Event) {
      const page = event.target === document;
      const target = page ? document.scrollingElement : event.target;
      if (!thumb || !(target instanceof HTMLElement)) return;
      const range = target.scrollHeight - target.clientHeight;
      if (range <= 1) return;
      const rect = target.getBoundingClientRect();
      const top = page ? 0 : Math.max(0, rect.top + target.clientTop);
      const bottom = page
        ? document.documentElement.clientHeight
        : Math.min(
            innerHeight,
            rect.top + target.clientTop + target.clientHeight,
          );
      const height = bottom - top - 8;
      if (height <= 0) return;
      const length = Math.min(
        height,
        Math.max(24, (height * target.clientHeight) / target.scrollHeight),
      );
      const progress = Math.max(0, Math.min(1, target.scrollTop / range));
      const right = page
        ? Math.min(
            innerWidth,
            document
              .getElementById('root')
              ?.querySelector('main')
              ?.getBoundingClientRect().right ?? innerWidth,
          )
        : Math.min(innerWidth, rect.right);
      thumb.style.height = length + 'px';
      thumb.style.transform = `translate3d(${right - 5}px, ${top + 4 + progress * (height - length)}px, 0)`;
      thumb.dataset.visible = 'true';
      window.clearTimeout(timeout);
      timeout = window.setTimeout(() => delete thumb.dataset.visible, 650);
    }

    document.addEventListener('scroll', showPosition, {
      capture: true,
      passive: true,
    });
    return () => {
      document.removeEventListener('scroll', showPosition, true);
      window.clearTimeout(timeout);
      delete thumb.dataset.visible;
    };
  }, [key]);
  return <div ref={ref} className={styles.thumb} aria-hidden="true" />;
}
