import { ApiError } from '@rental-hub/api-client';

/** 对外只展示可处理的状态，网络故障与权限失效分开提示。 */
export default function Notice({
  error,
  message,
  retry,
}: {
  error?: unknown;
  message?: string;
  retry?: () => void;
}) {
  const status = error instanceof ApiError ? error.status : 0;
  const reason =
    status === 403
      ? '暂无查看权限'
      : status === 404
        ? '当前范围已不可用，请切换公寓'
        : status === 409
          ? '经营范围或数据已变化，请重新加载'
          : '加载失败，请检查网络';
  return (
    <section className="card notice" role={error ? 'alert' : 'status'}>
      {message ?? reason}
      {retry && (
        <button type="button" onClick={retry}>
          重新加载
        </button>
      )}
    </section>
  );
}
