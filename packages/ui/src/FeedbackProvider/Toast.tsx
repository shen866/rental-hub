import { clsx } from 'clsx';
import {
  useContext,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';
import { feedback, FeedbackContent, symbols } from './FeedbackContent';
import { ModalLayers } from '../Modal/modalLayers';
const body = () => document.body;
const noop = () => () => {};

/**
 * 短提示。操作完成后短暂显示结果。
 * message 写结果，kind 设置语义，onDismiss 清除提示。
 * 提示挂载到最上层对话框，避免被模态背景隔离。
 *
 * @example
 * ```tsx
 * <Toast message={message} kind={kind} onDismiss={onDismiss} />
 * ```
 */
export function Toast({
  message,
  kind,
  onDismiss,
  onPause,
}: {
  message: string;
  kind: keyof typeof symbols;
  onPause?: (paused: boolean) => void;
  onDismiss: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const shown = useRef(false);
  const releasePause = useEffectEvent(() => onPause?.(false));
  const layers = useContext(ModalLayers);
  const topLayer = layers?.host ?? body;
  const host = useSyncExternalStore(layers?.subscribe ?? noop, topLayer);
  useLayoutEffect(() => {
    const node = ref.current;
    // 同一次提交可能移除旧抽屉，订阅更新后再向新宿主显示。
    if (!node.isConnected || host !== topLayer()) return;
    // 切换遮罩会重新创建门户节点，同一条提示只在首次显示时播放动画。
    if (shown.current) node.style.animation = 'none';
    node.showPopover();
    shown.current = true;
    return () => {
      releasePause();
      if (node.matches(':popover-open')) node.hidePopover();
    };
  }, [host, topLayer]);
  return createPortal(
    <div
      ref={ref}
      onMouseEnter={() => onPause?.(true)}
      onMouseLeave={(e) => onPause?.(e.currentTarget.matches(':focus-within'))}
      onFocus={() => onPause?.(true)}
      onBlur={(e) => onPause?.(e.currentTarget.matches(':hover'))}
      className={clsx(
        'tw:motion-safe:animate-[feedbackIn_.2s_ease-out]',
        'tw:fixed',
        'tw:[inset:max(--spacing(3.5),env(safe-area-inset-top))_auto_auto_50%]',
        'tw:[transform:translateX(-50%)]',
        'tw:m-0 tw:w-max tw:max-w-[min(var(--feedback-width),92vw)]',
        'tw:[&:popover-open]:flex',
        feedback,
      )}
      role={kind === 'error' ? 'alert' : 'status'}
      data-kind={kind}
      popover="manual"
    >
      <FeedbackContent kind={kind} message={message} />
      <button
        type="button"
        className="tw:shrink-0 tw:text-inverse tw:min-w-hit"
        aria-label="关闭提示"
        onClick={onDismiss}
      >
        ×
      </button>
    </div>,
    host,
  );
}
