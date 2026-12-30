import { clsx } from 'clsx';
import { type ReactNode } from 'react';

/**
 * 常驻说明。详情和表单里需要持续可见的规则。
 * 子元素写简短的办理条件或计算说明。
 * 常驻规则提示，随正文展示，不触发错误或加载状态播报。
 *
 * @example
 * ```tsx
 * <Note>起租日计入租期。</Note>
 * ```
 */
export function Note({ children }: { children: ReactNode }) {
  return (
    <div
      data-note=""
      className={clsx(
        'tw:rounded-control tw:bg-selected',
        'tw:px-lg tw:py-md',
        'tw:text-label tw:leading-[1.55] tw:text-accent tw:wrap-anywhere',
      )}
    >
      {children}
    </div>
  );
}
