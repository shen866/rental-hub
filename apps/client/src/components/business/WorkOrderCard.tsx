import type { ReactNode } from 'react';
import { Card } from '../ui/Layout';
import {
  type WorkOrderDto,
  workOrderTypeLabels,
  workOrderStatusLabels,
} from '@rental-hub/api-client';
/** 展示对象摘要，操作由调用页面根据权限提供。 */
export function WorkOrderCard({
  order: o,
  children,
}: {
  order: WorkOrderDto;
  children: ReactNode;
}) {
  return (
    <Card stack>
      <h3>
        {workOrderTypeLabels[o.type]} ·{' '}
        {o.rooms.map((r) => r.roomNo).join('、')} ·{' '}
        {workOrderStatusLabels[o.status]}
      </h3>
      <span>{o.description}</span>
      <small>
        {o.assignee ?? '未指派'} · 预计 {o.expectedCompletionAt.slice(0, 10)} ·{' '}
        {o.affectsRental && o.status !== 'COMPLETED'
          ? '限制出租'
          : '不限制出租'}
      </small>
      {children}
    </Card>
  );
}
