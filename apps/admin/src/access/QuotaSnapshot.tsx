import type { SystemOverviewDto } from '@rental-hub/api-client';
import { Button, Card, Tag } from '@rental-hub/ui';

export function QuotaSnapshot({
  data,
  open,
}: {
  data: SystemOverviewDto;
  open: () => void;
}) {
  const rows = [
    ['公寓数达限', data.fullUsers, data.users, '人'],
    ['房间数达限', data.fullRooms, data.users, '人'],
    ['成员数达限', data.fullMembers, data.apartments, '栋'],
  ] as const;
  return (
    <Card stack>
      <header className="tw:flex tw:items-center tw:justify-between tw:gap-sm">
        <h2>配额达限</h2>
        <Button appearance="link" onClick={open}>
          查看配额
        </Button>
      </header>
      {rows.map(([label, count, total, unit]) => (
        <div key={label}>
          <div className="tw:flex tw:justify-between tw:text-label tw:mb-sm">
            <span>{label}</span>
            <span className="tw:text-secondary tw:tabular-nums">
              <strong className="tw:text-text">{count}</strong> / {total} {unit}
            </span>
          </div>
          <div
            aria-hidden="true"
            className="tw:h-2 tw:rounded-pill tw:bg-track tw:overflow-hidden"
          >
            <div
              className="tw:h-full tw:rounded-pill tw:bg-accent"
              style={{ width: total ? (count / total) * 100 + '%' : '0%' }}
            />
          </div>
        </div>
      ))}
      <div className="tw:divider-t tw:pt-md tw:flex tw:flex-wrap tw:gap-sm">
        <Tag tone={data.exceededUsers ? 'warning' : 'neutral'}>
          用户超额 {data.exceededUsers} 人
        </Tag>
        <Tag tone={data.exceeded ? 'warning' : 'neutral'}>
          成员超额 {data.exceeded} 栋
        </Tag>
      </div>
      <p className="tw:text-caption tw:text-secondary">
        达限包含超额。公寓数和房间数按用户统计，成员数按公寓统计。
      </p>
    </Card>
  );
}
