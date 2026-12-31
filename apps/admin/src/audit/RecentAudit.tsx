import { usePlatformControllerLogs } from '@rental-hub/api-client';
import { Button, Card, Icon, LoadingState, Empty, Tag } from '@rental-hub/ui';
import { businessTime } from '@rental-hub/ui/calendar';
import { RequestFailure } from '../RequestFailure';
import { actionLabel } from './platformLabels';

const recentCount = 5;

/** 首页只展示操作类型和北京时间，具体对象与原因在审计页查看。 */
export function RecentAudit({ open }: { open: () => void }) {
  const logs = usePlatformControllerLogs();
  const rows = logs.data?.data.slice(0, recentCount);
  return (
    <Card>
      <header className="tw:flex tw:items-center tw:justify-between tw:gap-sm tw:mb-sm">
        <h2>最近操作</h2>
        <Button appearance="link" onClick={open}>
          查看审计
        </Button>
      </header>
      {logs.error ? (
        <RequestFailure
          error={logs.error}
          busy={logs.isFetching}
          retry={() => void logs.refetch()}
        />
      ) : !rows ? (
        <LoadingState>正在读取操作…</LoadingState>
      ) : !rows.length ? (
        <Empty>暂无平台操作</Empty>
      ) : (
        <ol className="tw:m-0 tw:p-0 tw:list-none">
          {rows.map((row, index) => (
            <li
              key={index}
              className="tw:flex tw:items-center tw:flex-wrap tw:gap-sm tw:divider-t tw:py-md tw:text-label"
            >
              <Icon name="History" size={16} className="tw:text-secondary" />
              <span className="tw:mr-auto">{actionLabel(row.action)}</span>
              {row.summary.startsWith('失败') && <Tag tone="error">失败</Tag>}
              <time
                dateTime={row.createdAt}
                className="tw:text-secondary tw:text-caption tw:tabular-nums"
              >
                {businessTime(row.createdAt)}
              </time>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
