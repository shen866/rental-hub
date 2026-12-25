import {
  type WorkOrderDto,
  workOrderStatusLabels,
  workOrderTypeLabels,
} from '@rental-hub/api-client';
import { type ReactNode } from 'react';
import { businessDay } from '../../lib/today';
import { betweenClasses } from '../../components/ui/styles';
import { Card, Tag } from '../../components/ui';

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
      <div className={betweenClasses}>
        <h3>
          {workOrderTypeLabels[o.type]} ·{' '}
          {o.rooms.map((r) => r.roomNo).join('、')}
        </h3>
        <Tag tone={o.status === 'COMPLETED' ? 'success' : 'error'}>
          {workOrderStatusLabels[o.status]}
        </Tag>
      </div>
      <span className="tw:whitespace-pre-wrap">{o.description}</span>
      <small>
        {o.assignee ?? '未指派'} · 预计 {businessDay(o.expectedCompletionAt)} ·{' '}
        {o.affectsRental && o.status !== 'COMPLETED'
          ? '限制出租'
          : '不限制出租'}
      </small>
      {children}
    </Card>
  );
}
