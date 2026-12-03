import { useLayoutEffect, useState } from 'react';

/** 先以隐藏状态挂载；在下一帧开始退场，避免同帧开关时 Popup 跳过 afterClose 并留下遮罩。 */
export default function usePopupVisible(open: boolean) {
  const [visible, setVisible] = useState(false);
  useLayoutEffect(() => {
    if (open) {
      setVisible(true);
      return;
    }
    if (!visible) return;
    const frame = requestAnimationFrame(() => setVisible(false));
    return () => cancelAnimationFrame(frame);
  }, [open, visible]);
  return visible;
}
