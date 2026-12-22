import { clsx } from 'clsx';
import { softButtonClasses } from '../ui/controlStyles';
import { cardClasses } from '../ui/layoutStyles';
import { errorPresentation } from './errorPresentation';

/**
 * 请求提示。加载失败、权限变化或范围不可用。
 * 传 error 让组件区分状态，retry 用于重新加载，message 可指定提示。
 * 对外只展示可处理的状态，网络故障与权限失效分开提示。
 *
 * @example
 * ```tsx
 * <Notice error={error} retry={reload} />
 * ```
 */
export default function Notice({
  error,
  message,
  retry,
  busy = false,
}: {
  error?: unknown;
  message?: string;
  busy?: boolean;
  retry?: () => void;
}) {
  return (
    <section
      data-drawer-surface=""
      className={clsx(
        cardClasses,
        'tw:grid tw:justify-items-center tw:gap-sm',
        'tw:text-center',
        error ? 'tw:text-error-fg' : 'tw:text-secondary',
      )}
      role={error ? 'alert' : 'status'}
    >
      {message ?? errorPresentation(error)}
      {retry && (
        <button
          className={clsx(softButtonClasses, 'tw:min-h-hit tw:ml-1.5')}
          type="button"
          disabled={busy}
          aria-busy={busy}
          onClick={retry}
        >
          {busy ? '加载中…' : '重新加载'}
        </button>
      )}
    </section>
  );
}
