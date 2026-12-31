import { clsx } from 'clsx';
import {
  useContext,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { ModalLayers, registerBackdrop } from './modalLayers';
import styles from './Modal.module.css';

function isBackdrop(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false;
  const { left, right, top, bottom } =
    event.currentTarget.getBoundingClientRect();
  return (
    event.clientX < left ||
    event.clientX > right ||
    event.clientY < top ||
    event.clientY > bottom
  );
}

const defaultSurface = clsx(
  'tw:w-[min(var(--confirm-width),90vw)] tw:max-h-[90dvh] tw:p-xl',
  'tw:overflow-auto',
  'tw:rounded-dialog tw:border-0 tw:bg-surface tw:shadow-modal',
  'tw:text-text',
);
/** 原生模态层。默认使用居中卡片，完整自定义外观传 surfaceClassName。
 * 有可见标题时传 labelledBy，initialFocus 在打开后优先于浏览器默认焦点。
 * onOpen 可返回清理函数，随模态层关闭一起释放。
 */
export function Modal({
  label,
  labelledBy,
  describedBy,
  initialFocus,
  surfaceClassName = defaultSurface,
  className = '',
  children,
  footer,
  onClose,
  busy = false,
  dismissible = true,
  fixedLayout = false,
  onOpen,
}: {
  label: string;
  labelledBy?: string;
  describedBy?: string;
  initialFocus?:
    | RefObject<HTMLElement | null>
    | ((dialog: HTMLDialogElement) => HTMLElement | null);
  className?: string;
  surfaceClassName?: string;
  children?: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  busy?: boolean;
  dismissible?: boolean;
  /** 外层已有固定高度时，由布局自身响应视口缩放。 */
  fixedLayout?: boolean;
  onOpen?: (dialog: HTMLDialogElement) => () => void;
}) {
  const layers = useContext(ModalLayers);
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOnBackdrop = useRef(false);
  const initialize = useEffectEvent((dialog: HTMLDialogElement) => {
    const cleanup = onOpen?.(dialog);
    const target =
      typeof initialFocus === 'function'
        ? initialFocus(dialog)
        : initialFocus?.current;
    if (target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({
        block: 'nearest',
        container: 'nearest',
      } as ScrollIntoViewOptions);
    }
    return cleanup;
  });
  useLayoutEffect(() => {
    ref.current.scrollTop = 0;
  }, [label]);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    const releaseBackdrop = registerBackdrop(dialog);
    const remove = layers?.mount(dialog);
    const cleanup = initialize(dialog);
    // 锚定面板已按可用空间定位。只在打开时取一次高度，保留 max-height 对键盘和窗口的约束。
    if (!fixedLayout) dialog.style.height = getComputedStyle(dialog).height;
    return () => {
      cleanup?.();
      if (!fixedLayout) dialog.style.removeProperty('height');
      dialog.close();
      releaseBackdrop();
      remove?.();
    };
  }, [layers, fixedLayout]);
  const canDismiss = dismissible && !busy;
  return (
    <dialog
      className={clsx(
        styles.dialog,
        'tw:motion-reduce:animate-none',
        surfaceClassName,
        className,
      )}
      ref={ref}
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      aria-busy={busy}
      onCancel={(e) => {
        e.stopPropagation();
        e.preventDefault();
        if (canDismiss) onClose();
      }}
      onPointerDownCapture={(e) => {
        // 从内容区拖到遮罩时，浏览器也可能把 click 派发给 dialog。
        pressedOnBackdrop.current = canDismiss && isBackdrop(e);
      }}
      onPointerCancelCapture={() => {
        pressedOnBackdrop.current = false;
      }}
      onClick={(e) => {
        const startedOutside = pressedOnBackdrop.current;
        pressedOnBackdrop.current = false;
        if (canDismiss && startedOutside && isBackdrop(e)) onClose();
      }}
    >
      {children}
      {footer && (
        <footer className="tw:sticky tw:bottom-0 tw:z-2 tw:bg-surface">
          {footer}
        </footer>
      )}
    </dialog>
  );
}
