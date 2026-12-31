import { ApiError } from '@rental-hub/api-client';
import Notice from '@rental-hub/frontend/Notice';

export function RequestFailure({
  error,
  retry,
  busy,
}: {
  error: unknown;
  retry: () => void;
  busy: boolean;
}) {
  return (
    <Notice
      error={error}
      busy={busy}
      retry={retry}
      message={
        error instanceof ApiError && error.status === 403
          ? '当前账号没有访问权限'
          : '加载失败，请检查网络后重试'
      }
    />
  );
}
