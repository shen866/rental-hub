import { masterLeasesControllerList } from '@rental-hub/api-client';
import { useQueries } from '@tanstack/react-query';
import { useState } from 'react';
import { useScope } from '../../auth/useScope';
import { Notice } from '../../components/business';
import {
  Button,
  Card,
  Drawer,
  Flex,
  ListRow,
  LoadingState,
  Tag,
} from '../../components/ui';
import { today } from '../../lib/today';
import { contractExpiry, reminderDays } from './contractExpiry';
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
  const day = today();
  const rows = scope.apartments
    .map((a, i) => {
      const query = results[i];
      const lease = query.isSuccess
        ? query.data.find((m) => m.performanceStatus !== 'ENDED')
        : undefined;
      const expiry =
        lease?.status === 'EXPIRED'
          ? '已过期'
          : contractExpiry(lease?.endDate, day);
      return {
        id: a.apartmentId,
        name: label(a.apartmentId, a.name),
        query,
        lease,
        expiry,
      };
    })
    .sort(
      (a, b) =>
        Number(!!b.expiry) - Number(!!a.expiry) ||
        (a.lease?.endDate ?? '9999').localeCompare(b.lease?.endDate ?? '9999'),
    );
  if (!rows.length)
    return <Notice message="当前公寓组合没有可查看的拿房合同" />;
  const due = rows.filter((row) => row.expiry).length;
  return (
    <Flex
      direction="column"
      gap="card-gap"
      className="tw:mx-auto tw:max-w-4xl tw:w-full"
    >
      <Card>
        <h2>合同档案与接管</h2>
        <small>
          {results.some((q) => q.isError)
            ? '部分公寓读取失败，到期统计不完整'
            : results.some((q) => q.isPending)
              ? '正在统计到期合同…'
              : `已过期或 ${reminderDays} 天内到期 · ${due} 份`}
        </small>
        {rows.map(({ id, name, query, lease, expiry }) =>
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
            <div
              key={id}
              className="tw:flex tw:items-center tw:gap-sm tw:not-first:divider-t"
            >
              <ListRow
                title={name}
                description={
                  lease ? (
                    <>
                      <span className="tw:block">
                        {lease.landlord?.name || '房东未登记'} ·{' '}
                        {lease.performanceStatus === 'AWAITING_TAKEOVER'
                          ? '待接管'
                          : '经营中'}
                      </span>
                      <span className="tw:block tw:tabular-nums">
                        <span className="tw:whitespace-nowrap">
                          {lease.startDate.slice(0, 10)}
                        </span>{' '}
                        至{' '}
                        <span className="tw:whitespace-nowrap">
                          {lease.endDate?.slice(0, 10) || '未设到期日'}
                        </span>
                      </span>
                      {expiry && (
                        <span className="tw:block tw:mt-xs">
                          <Tag tone={expiry === '已过期' ? 'error' : 'warning'}>
                            {expiry}
                          </Tag>
                        </span>
                      )}
                    </>
                  ) : (
                    '暂无在履合同'
                  )
                }
                tail={lease ? undefined : '查看档案'}
                onClick={() => select({ id, item: lease?.id })}
              />
              {lease && (
                <Button
                  appearance="link"
                  className="tw:shrink-0"
                  aria-label={name + ' · 档案与接管'}
                  onClick={() => select({ id })}
                >
                  {lease.performanceStatus === 'AWAITING_TAKEOVER'
                    ? '接管'
                    : '档案'}
                </Button>
              )}
            </div>
          ),
        )}
      </Card>
      {target && (
        <Drawer
          size="large"
          title={
            label(target.id) + (target.item ? ' · 拿房合同' : ' · 合同档案')
          }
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
