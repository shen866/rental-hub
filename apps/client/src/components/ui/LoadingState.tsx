import { type ReactNode } from 'react';
import { cardClasses } from './layoutStyles';

/**
 * 加载状态。请求尚未返回时占位。
 * 子元素说明正在加载的对象，状态区域会向辅助技术播报。
 *
 * @example
 * ```tsx
 * <LoadingState>正在加载账单…</LoadingState>
 * ```
 */
export function LoadingState({ children }: { children: ReactNode }) {
  return (
    <section
      data-drawer-surface=""
      className={
        cardClasses +
        ' tw:flex tw:items-center tw:justify-center tw:text-secondary tw:min-h-hit tw:text-center tw:[&_button]:ml-1.5'
      }
      role="status"
      aria-live="polite"
    >
      <span
        className="tw:inline-block tw:border-2 tw:border-solid tw:border-divider tw:border-t-accent tw:rounded-full tw:size-lg tw:mr-sm tw:align-middle tw:motion-safe:animate-spin"
        aria-hidden
      />
      {children}
    </section>
  );
}
