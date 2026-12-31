import type { ComponentProps, RefObject } from 'react';
import { Modal } from '../Modal/Modal';
import type { PanelPosition } from './panelPosition';

/** 跟踪触发控件、滚动容器和软键盘，不因面板内容更新重新打开对话框。 */
export function AnchoredPanel({
  anchor,
  position,
  ...props
}: Omit<ComponentProps<typeof Modal>, 'onOpen' | 'className'> & {
  anchor: RefObject<HTMLElement | null>;
  position: PanelPosition;
}) {
  /** 只在原生顶层已打开后测量，关闭时释放全部监听。 */
  function observe(panel: HTMLDialogElement) {
    const trigger = anchor.current;
    const viewport = window.visualViewport;
    /** 布局断点取自面板样式，可见范围随软键盘与缩放变化。 */
    function place() {
      if (!trigger?.isConnected) return;
      const left = viewport?.offsetLeft ?? 0,
        top = viewport?.offsetTop ?? 0;
      const width = viewport?.width ?? innerWidth,
        height = viewport?.height ?? innerHeight;
      position(panel, trigger.getBoundingClientRect(), {
        left,
        top,
        width,
        height,
        bottom: top + height,
        right: left + width,
        mobile:
          getComputedStyle(panel).getPropertyValue('--panel-compact').trim() ===
          '1',
      });
    }
    const observer = new ResizeObserver(place);
    observer.observe(panel);
    if (trigger) observer.observe(trigger);
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    viewport?.addEventListener('resize', place);
    viewport?.addEventListener('scroll', place);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      viewport?.removeEventListener('resize', place);
      viewport?.removeEventListener('scroll', place);
    };
  }
  return (
    <Modal
      {...props}
      onOpen={observe}
      className="tw:max-panel:[--panel-compact:1]"
    />
  );
}
