import { clsx } from 'clsx';
import { linkClasses } from '../../ui/controlStyles';
/** 展示调用方提供的错误和可选重试操作。 */
export default function ActionError({
  message,
  retry,
  busy = false,
  action = '刷新核对',
}: {
  message?: string;
  busy?: boolean;
  retry?: () => void;
  action?: string;
}) {
  if (!message && !retry) return null;
  return (
    <div
      role={message ? 'alert' : undefined}
      className={clsx(
        'tw:flex tw:items-center tw:justify-between tw:flex-wrap tw:gap-sm',
        'tw:bg-error-bg tw:rounded-control',
        'tw:px-md',
        'tw:text-error-fg',
      )}
    >
      {message}
      {retry && (
        <button
          className={clsx(linkClasses, 'tw:shrink-0')}
          type="button"
          disabled={busy}
          aria-busy={busy}
          onClick={retry}
        >
          {action}
        </button>
      )}
    </div>
  );
}
