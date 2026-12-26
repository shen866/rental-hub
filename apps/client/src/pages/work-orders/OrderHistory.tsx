import { type WorkOrderDto } from '@rental-hub/api-client';
import { Card } from '../../components/ui';

export function OrderHistory({ order: o }: { order: WorkOrderDto }) {
  const events = [
    { at: o.createdAt, name: '创建 · ' + o.createdByName },
    ...o.assignments.map((a) => ({ at: a.at, name: '派工 · ' + a.name })),
    ...(o.completedAt ? [{ at: o.completedAt, name: '完工' }] : []),
    ...(o.acceptedAt ? [{ at: o.acceptedAt, name: '验收' }] : []),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return (
    <Card flush className="tw:mt-card-gap">
      {events.map((event, index) => (
        <div
          key={index}
          className="tw:py-md tw:divider-b tw:last:border-0 tw:wrap-anywhere"
        >
          <strong>{event.name}</strong>
          <small className="tw:block tw:tabular-nums">
            {new Date(event.at).toLocaleString('zh-CN', {
              timeZone: 'Asia/Shanghai',
            })}
          </small>
        </div>
      ))}
    </Card>
  );
}
