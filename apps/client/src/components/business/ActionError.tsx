import { ApiError } from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';

/** 未收到明确结果时引导刷新核对，不自动重发写请求。 */
export default function ActionError({ error }: { error: unknown }) {
  const { refresh } = useScope();
  if (!error) return null;
  const known = error instanceof ApiError && error.status < 500;
  return (
    <div role="alert">
      {known ? error.message : '未能确认结果，请刷新核对后再操作。'}
      <button type="button" onClick={refresh}>
        刷新核对
      </button>
    </div>
  );
}
