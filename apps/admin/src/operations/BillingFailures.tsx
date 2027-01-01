import { usePlatformControllerBillingFailures } from '@rental-hub/api-client';
import { Card, Empty, LoadingState } from '@rental-hub/ui';
import { businessTime } from '@rental-hub/ui/calendar';
import Notice from '@rental-hub/frontend/Notice';
import { refreshSeconds } from './useOperations';

const labels: Record<string, string> = {
  DB_CONNECTION_TIMEOUT: '数据库连接超时',
  VALIDATION_FAILED: '合同或费用校验失败',
  INCOMPLETE: '出账尚未完成',
};

export function BillingFailures() {
  const query = usePlatformControllerBillingFailures({
    query: { refetchInterval: refreshSeconds * 1000 },
    request: { cache: 'no-store' },
  });
  if (query.error)
    return (
      <Notice
        error={query.error}
        busy={query.isFetching}
        retry={() => void query.refetch()}
      />
    );
  if (!query.data) return <LoadingState>正在读取出账诊断…</LoadingState>;
  const failures = query.data.data;
  if (!failures.length)
    return (
      <Card>
        <Empty>暂无未解决的出账异常</Empty>
      </Card>
    );
  return (
    <Card stack>
      <small>
        显示最近 100
        条未解决记录。可用任务编号核对服务日志，修复后由经办人在业务端重试。
      </small>
      {failures.map((row) => (
        <div
          key={row.id}
          className="tw:divider-t tw:pt-md tw:grid tw:gap-xs tw:wrap-anywhere"
        >
          <strong>
            {row.apartmentName} · {row.side === 'PAYABLE' ? '应付' : '应收'}出账
          </strong>
          <span>
            {labels[row.diagnosis] ?? '未分类异常'} · {row.diagnosis}
          </span>
          <small>
            出账截至 {row.throughDate} · 发起于 {businessTime(row.createdAt)}
          </small>
          <small>任务编号 {row.id}</small>
        </div>
      ))}
    </Card>
  );
}
