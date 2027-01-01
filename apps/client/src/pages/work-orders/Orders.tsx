import { useRead } from '../../auth/useRead';
import {
  workOrdersControllerList,
  usersControllerListOptions,
} from '@rental-hub/api-client';
import { useQueries } from '@tanstack/react-query';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Notice } from '../../components/business';
import { Choice, Grid, Pager, Empty, LoadingState } from '@rental-hub/ui';
import { useScope } from '../../auth/useScope';
import { WorkOrderCard } from './WorkOrderCard';
import { OrderDetail } from './OrderDetail';
import { orderPriority, type OrderScope } from './orderSummary';

const pageSize = 20;

/** 跨栋第 N 页只需合并各栋前 N 页。单栋直接定位目标页。 */
export function Orders({
  ids,
  roomId,
  scope,
  accepted,
}: {
  ids: string[];
  roomId?: string;
  scope: OrderScope;
  accepted: () => void;
}) {
  const [page, go] = useState(1);
  const [selected, select] = useState<string>();
  const { scope: workspace, label, can } = useScope();
  const multi = ids.length > 1;
  const [person, setPerson] = useState('');
  const canFilter = !multi && can(ids[0], 'work_order:manage');
  const people = useRead(
    ids[0],
    ['assignees'],
    usersControllerListOptions,
    canFilter,
  );
  const assigneeId = canFilter && person ? person : undefined;
  function request(id: string, index: number) {
    return {
      queryKey: [
        ...workspace.queryKey,
        id,
        'orders',
        scope,
        index,
        roomId,
        assigneeId,
      ],
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const target = await workspace.enter(id);
        return (
          await workOrdersControllerList(
            {
              scope: scope === 'LOG' ? undefined : scope,
              page: index,
              assigneeId,
              pageSize,
              roomId,
            },
            { ...target.request, signal },
          )
        ).data;
      },
    };
  }
  const first = useQueries({
    queries: ids.map((id) => request(id, multi ? 1 : page)),
  });
  const total = first.reduce((count, q) => count + (q.data?.total ?? 0), 0);
  const rest = useQueries({
    queries: multi
      ? first.flatMap((q, i) => {
          const pages = Math.min(
            page,
            Math.ceil((q.data?.total ?? 0) / pageSize),
          );
          return Array.from({ length: Math.max(0, pages - 1) }, (_, j) =>
            request(ids[i], j + 2),
          );
        })
      : [],
  });
  const queries = [...first, ...rest];
  const failed = queries.filter((q) => q.error);
  const loading = queries.some((q) => q.isPending);
  const empty = first.filter((q) => q.data?.total === 0).length;
  const offset = multi ? (page - 1) * pageSize : 0;
  const items = queries
    .flatMap((q) => q.data?.items ?? [])
    .sort(orderPriority(scope))
    .slice(offset, offset + pageSize);
  const current = items.find((o) => o.id === selected);
  return (
    <>
      {canFilter && people.error && (
        <Notice error={people.error} retry={() => void people.refetch()} />
      )}
      {canFilter && people.data && (
        <Choice
          autoWidth
          label="筛选负责人"
          value={person}
          onChange={(value) => {
            go(1);
            setPerson(value);
          }}
          options={[
            { value: '', label: '全部负责人' },
            ...people.data.map((u) => ({ value: u.id, label: u.username })),
          ]}
        />
      )}
      {failed.length > 0 && (
        <Notice
          message="部分工单加载失败，当前结果可能不完整"
          busy={failed.some((q) => q.isFetching)}
          retry={() => failed.forEach((q) => void q.refetch())}
        />
      )}
      {loading ? (
        <LoadingState>正在读取工单…</LoadingState>
      ) : (
        <>
          {!total && !failed.length && <Empty>暂无工单</Empty>}
          {!!total && multi && (
            <small aria-live="polite">
              {failed.length ? '已加载' : '共'} {total} 单
              {scope === 'OPEN' ? ' · 按预计完工时间排序' : ''}
              {empty > 0 ? ' · ' + empty + ' 栋暂无工单' : ''}
            </small>
          )}
          {!!items.length && (
            <Grid>
              {items.map((o) => (
                <WorkOrderCard
                  key={o.id}
                  apartment={label(o.apartmentId)}
                  order={o}
                  open={() => select(o.id)}
                />
              ))}
            </Grid>
          )}
          {(total > 0 || page > 1) && (
            <Pager
              page={page}
              total={total}
              onPageChange={(next) => {
                select(undefined);
                go(next);
              }}
            />
          )}
        </>
      )}
      {current &&
        createPortal(
          <OrderDetail
            key={current.id}
            order={current}
            id={current.apartmentId}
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
