import type { ReactNode } from 'react';
import { Card } from '../ui/Layout';
import { type VisitDto, type Booking } from '@rental-hub/api-client';
/** 展示对象摘要，操作由调用页面根据权限提供。 */
export function ProspectCard({
  row,
  roomNo,
  children,
}: {
  row: VisitDto | Booking;
  roomNo?: string;
  children: ReactNode;
}) {
  return (
    <Card stack>
      <h3>
        {roomNo ?? '未指定房间'} · {row.contactName} · {row.phone}
      </h3>
      <span>{row.note}</span>
      {children}
    </Card>
  );
}
