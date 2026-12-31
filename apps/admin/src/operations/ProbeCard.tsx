import type { UseQueryResult } from '@tanstack/react-query';
import { ApiError, type HealthStatus } from '@rental-hub/api-client';
import { Card, Tag } from '@rental-hub/ui';
import { businessTime } from '@rental-hub/ui/calendar';
import { InvalidProbe } from './useOperations';

function duration(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  if (hours >= 24)
    return Math.floor(hours / 24) + ' 天 ' + (hours % 24) + ' 小时';
  if (hours)
    return hours + ' 小时 ' + Math.floor((seconds % 3600) / 60) + ' 分钟';
  return seconds >= 60 ? Math.floor(seconds / 60) + ' 分钟' : seconds + ' 秒';
}

export function ProbeCard({
  title,
  query,
  database = false,
  compact = false,
}: {
  title: string;
  query: UseQueryResult<HealthStatus>;
  database?: boolean;
  compact?: boolean;
}) {
  const { data, error, isPending } = query;
  const unavailable =
    database && error instanceof ApiError && error.status === 503;
  const headline = isPending
    ? '采集中…'
    : unavailable
      ? '未就绪'
      : error instanceof InvalidProbe
        ? '探针异常'
        : error
          ? '无法获取'
          : database
            ? '已就绪'
            : '运行正常';
  const sample = error ? query.errorUpdatedAt : query.dataUpdatedAt;
  const status = (
    <div className="tw:flex tw:items-center tw:justify-between">
      <h3>{title}</h3>
      <Tag tone={isPending ? 'neutral' : error ? 'error' : 'success'}>
        {headline}
      </Tag>
    </div>
  );
  if (compact)
    return (
      <div>
        {status}
        {!database && data && !error && (
          <p className="tw:text-caption tw:text-secondary">
            已运行 {duration(data.uptime)}
          </p>
        )}
      </div>
    );
  return (
    <Card stack>
      {status}
      <p className="tw:text-label tw:text-secondary">
        {error
          ? unavailable
            ? '就绪探针返回 503，请检查数据库连接。'
            : '本次未取得有效状态，请重试。'
          : !database && data
            ? '已运行 ' + duration(data.uptime)
            : database
              ? '通过数据库连接检查确认服务就绪。'
              : '检查 API 进程是否响应。'}
      </p>
      <div className="tw:divider-t tw:pt-md tw:text-caption tw:text-secondary tw:tabular-nums">
        <p>
          本次采集 ·{' '}
          {sample ? businessTime(new Date(sample).toISOString()) : '等待响应'}
        </p>
        <p>最近成功 · {data ? businessTime(data.timestamp) : '暂无记录'}</p>
      </div>
    </Card>
  );
}
