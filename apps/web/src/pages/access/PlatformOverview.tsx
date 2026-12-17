import { Card } from 'antd-mobile';
import type { SystemOverviewDto } from '@rental-hub/api-client';

/** 工作台和配额页展示同一组系统汇总。 */
export default function PlatformOverview({
  stats,
}: {
  stats: SystemOverviewDto;
}) {
  return (
    <Card className="card-frame h-full" title="系统概览">
      <div className="grid grid-cols-3 gap-3 tabular-nums rounded-lg p-3 bg-surface-info text-brand-ink">
        {[
          ['用户', stats.users],
          ['公寓', stats.apartments],
          ['房间', stats.rooms],
        ].map(([key, n]) => (
          <div key={key}>
            <p className="supporting-text">{key}</p>
            <strong className="text-ui-title">{n.toLocaleString()}</strong>
          </div>
        ))}
      </div>
      <p className="supporting-text mt-3">
        达到上限 · 用户 {stats.fullUsers} 人，成员 {stats.fullMembers} 套，房间{' '}
        {stats.fullRooms} 套
      </p>
      <p
        className={
          stats.exceeded ? 'text-status-warning font-semibold' : 'text-muted'
        }
      >
        超额公寓 {stats.exceeded} 套
      </p>
    </Card>
  );
}
