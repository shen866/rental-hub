import {
  workOrderStatusLabels,
  workOrderTypeLabels,
  type WorkOrderDto,
} from '@rental-hub/api-client';
import { businessDay, today } from '../../lib/today';
import { Card, ListRow, Tag } from '../../components/ui';
import { blocksRental, orderTone, roomNumbers } from './orderSummary';

export function WorkOrderCard({
  apartment,
  order: o,
  open,
}: {
  apartment: string;
  order: WorkOrderDto;
  open: () => void;
}) {
  const due = businessDay(o.expectedCompletionAt);
  const overdue = !o.completedAt && due < today();
  return (
    <Card flush>
      <ListRow
        title={workOrderTypeLabels[o.type] + ' · ' + roomNumbers(o)}
        description={
          <>
            <span className="tw:block tw:wrap-anywhere">{apartment}</span>
            <span className="tw:text-text tw:line-clamp-2">
              {o.description}
            </span>
            <span className="tw:block tw:mt-xs tw:tabular-nums">
              {o.assignee ?? '未指派'} ·{' '}
              {o.completedAt ? (
                '完工 ' + businessDay(o.completedAt)
              ) : overdue ? (
                <b className="tw:text-error-fg">已逾期 · {due}</b>
              ) : (
                '预计 ' + due
              )}
            </span>
          </>
        }
        tail={
          <span className="tw:grid tw:justify-items-end tw:gap-xs">
            <Tag tone={orderTone[o.status]}>
              {workOrderStatusLabels[o.status]}
            </Tag>
            {blocksRental(o) && <Tag tone="error">限制出租</Tag>}
          </span>
        }
        onClick={open}
      />
    </Card>
  );
}
