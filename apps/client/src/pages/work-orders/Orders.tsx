import { workOrdersControllerList } from '@rental-hub/api-client';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Notice } from '../../components/business';
import { Grid, Pager, Empty } from '../../components/ui';
import { useRead } from '../../auth/useRead';
import { WorkOrderCard } from './WorkOrderCard';
import { OrderDetail } from './OrderDetail';

/** 详情始终从当前页读取，工单移出列表后立即退出办理。 */
export function Orders({
  id,
  roomId,
  scope,
  accepted,
}: {
  id: string;
  roomId?: string;
  scope: 'OPEN' | 'CLOSED' | 'LOG';
  accepted: () => void;
}) {
  const [page, go] = useState(1);
  const [selected, select] = useState<string>();
  const orders = useRead(id, ['orders', scope, page, roomId], (r) =>
    workOrdersControllerList(
      {
        scope: scope === 'LOG' ? undefined : scope,
        page,
        pageSize: 20,
        roomId,
      },
      r,
    ),
  );

  if (orders.error)
    return (
      <Notice
        error={orders.error}
        retry={() => void orders.refetch()}
        busy={orders.isFetching}
      />
    );
  if (!orders.data) return <Notice message="正在读取工单…" />;
  const { items, total } = orders.data;
  if (!total) return <Empty>暂无工单</Empty>;
  const current = items.find((o) => o.id === selected);
  return (
    <>
      <Grid>
        {items.map((o) => (
          <WorkOrderCard key={o.id} order={o} open={() => select(o.id)} />
        ))}
      </Grid>
      <Pager
        page={page}
        total={total}
        onPageChange={(next) => {
          select(undefined);
          go(next);
        }}
      />
      {current &&
        createPortal(
          <OrderDetail
            key={current.id}
            order={current}
            id={id}
            historyOnly={scope === 'LOG'}
            close={() => select(undefined)}
            accepted={() => {
              select(undefined);
              accepted();
            }}
            removed={() => {
              select(undefined);
              if (page > 1 && items.length === 1) go(page - 1);
            }}
          />,
          document.body,
        )}
    </>
  );
}
