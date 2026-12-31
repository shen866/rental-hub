import type { OperationsDto } from '@rental-hub/api-client';
import { Card, Tag } from '@rental-hub/ui';
import { businessTime } from '@rental-hub/ui/calendar';

const rows = [
  ['release', '发布或回滚'],
  ['backup', '数据库备份'],
  ['restore', '隔离恢复核对'],
] as const;
const labels = {
  success: '成功',
  failure: '失败',
  difference: '存在差异',
  missing: '暂无记录',
  unavailable: '无法读取',
} as const;
const backupWarningHours = 24;

export function TaskRecords({ data }: { data: OperationsDto }) {
  return (
    <Card>
      <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-sm tw:pb-md">
        <h3>当前版本</h3>
        <span className="tw:min-w-0 tw:wrap-anywhere tw:text-secondary tw:tabular-nums">
          {data.version ?? '版本未记录'}
        </span>
      </div>
      {rows.map(([key, title]) => {
        const { result, completedAt } = data[key];
        const stale =
          key === 'backup' &&
          completedAt &&
          Date.parse(data.collectedAt) - Date.parse(completedAt) >
            backupWarningHours * 3600000;
        const tone =
          result === 'success'
            ? stale
              ? 'warning'
              : 'success'
            : result === 'missing'
              ? 'neutral'
              : result === 'failure'
                ? 'error'
                : 'warning';
        return (
          <div
            className="tw:divider-t tw:flex tw:items-center tw:justify-between tw:gap-sm tw:py-md"
            key={key}
          >
            <div>
              <strong>{title}</strong>
              {completedAt && (
                <p className="tw:text-caption tw:min-w-0 tw:wrap-anywhere tw:text-secondary tw:tabular-nums">
                  完成于 {businessTime(completedAt)}
                </p>
              )}
              {stale && (
                <p className="tw:text-caption tw:text-warning-fg">
                  记录已过期，超过 {backupWarningHours} 小时未更新
                </p>
              )}
            </div>
            <Tag tone={tone}>{labels[result]}</Tag>
          </div>
        );
      })}
      <p className="tw:divider-t tw:pt-md tw:text-caption tw:text-secondary">
        采集于 {businessTime(data.collectedAt)} · 仅显示各任务最近一次完成结果
      </p>
    </Card>
  );
}
