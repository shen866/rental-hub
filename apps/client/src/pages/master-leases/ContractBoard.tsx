import { masterLeasesControllerList } from '@rental-hub/api-client';
import { useQueries } from '@tanstack/react-query';
import { useState } from 'react';
import { useScope } from '../../auth/useScope';
import { Notice } from '../../components/business';
import { Card, Drawer, Flex, ListRow, LoadingState } from '../../components/ui';
import { allPages } from '../../lib/allPages';
import { adminDrawerClasses } from '../../styles/drawerLayouts';
import { ContractDetail } from './ContractDetail';
import { Contracts } from './Contracts';

/** 按到期日对照当前授权范围，历史合同和未签楼栋仍可单独办理。 */
export function ContractBoard() {
  const { scope, label } = useScope();
  const [target, select] = useState<{ id: string; item?: string }>();
  const results = useQueries({
    queries: scope.apartments.map(({ apartmentId: id }) => ({
      queryKey: [...scope.queryKey, id, 'contract-board'],
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const request = { ...(await scope.enter(id)).request, signal };
        return allPages((page, pageSize) =>
          masterLeasesControllerList({ page, pageSize }, request),
        );
      },
    })),
  });
  const rows = scope.apartments
    .map((a, i) => ({
      id: a.apartmentId,
      name: label(a.apartmentId, a.name),
      query: results[i],
      lease: results[i].data?.find((m) => m.performanceStatus !== 'ENDED'),
    }))
    .sort((a, b) =>
      (a.lease?.endDate ?? '~').localeCompare(b.lease?.endDate ?? '~'),
    );
  if (!rows.length)
    return <Notice message="当前公寓组合没有可查看的拿房合同" />;
  return (
    <Flex direction="column" gap="card-gap">
      <Card>
        <h2>到期看板</h2>
        {rows.map(({ id, name, query, lease }) =>
          query.error ? (
            <Notice
              key={id}
              message={name + ' 读取失败'}
              busy={query.isFetching}
              retry={() => void query.refetch()}
            />
          ) : query.isPending ? (
            <LoadingState key={id}>正在读取{name}…</LoadingState>
          ) : (
            <ListRow
              key={id}
              title={name}
              icon="Landlord"
              description={
                lease
                  ? (lease.status === 'EXPIRED' ? '已过期 ' : '到期 ') +
                    (lease.endDate?.slice(0, 10) ?? '未设置') +
                    (lease.performanceStatus === 'AWAITING_TAKEOVER'
                      ? ' · 待接管'
                      : '')
                  : '暂无在履合同'
              }
              tail={lease ? '详情' : '办理'}
              onClick={() => select({ id, item: lease?.id })}
            />
          ),
        )}
      </Card>
      <Card>
        <h3>合同档案与接管</h3>
        {rows.map(({ id, name }) => (
          <ListRow
            key={id}
            title={name}
            icon="File"
            onClick={() => select({ id })}
          />
        ))}
      </Card>
      {target && (
        <Drawer
          title="拿房合同"
          className={adminDrawerClasses}
          grouped
          onClose={() => select(undefined)}
        >
          {target.item ? (
            <ContractDetail
              removed={() => select(undefined)}
              id={target.id}
              item={target.item}
            />
          ) : (
            <Contracts id={target.id} />
          )}
        </Drawer>
      )}
    </Flex>
  );
}
