import { useQueries } from '@tanstack/react-query';
import { Fragment, useState, type ReactNode } from 'react';
import { useScope } from '../../auth/useScope';
import { Button, Choice, Drawer, Flex, Card, Pager } from '@rental-hub/ui';
import { ApartmentChoices } from './ApartmentChoices';
import Notice from '@rental-hub/frontend/Notice';

const pageSize = 20;

type Props<T> = {
  apt?: string | null;
  apartmentShown?: boolean;
  queryKey: readonly unknown[];
  load: (
    request: RequestInit,
    page: number,
    size: number,
  ) => Promise<{ items: T[]; total: number }>;
  compare: (left: T, right: T) => number;
  children: (id: string, item: T, apartment: string) => ReactNode;
  action?: { title: string; permission: string; open: (id: string) => void };
  paged?: boolean;
  pageSummary?: (rows: T[], total: number) => ReactNode;
};

/** 单栋接口的顺序必须和 compare 一致。第 n 页只需各栋前 n 页，已读取的页由查询缓存复用。 */
export function PortfolioRows<T extends { id: string }>({
  apt,
  apartmentShown = false,
  queryKey,
  load,
  compare,
  children,
  action,
  paged = false,
  pageSummary,
}: Props<T>) {
  const { scope, label, selection, can } = useScope();
  const [filter, setFilter] = useState('');
  const criteria = JSON.stringify([apt, filter, queryKey]);
  const [position, setPosition] = useState({ criteria, page: 1 });
  const page = criteria === position.criteria ? position.page : 1;
  if (criteria !== position.criteria) setPosition({ criteria, page: 1 });
  const [choosing, choose] = useState(false);
  const members = scope.apartments.filter(
    (a) => !(apt || filter) || a.apartmentId === (apt || filter),
  );
  const writable = action
    ? members.filter((a) => can(a.apartmentId, action.permission))
    : [];
  function query(id: string, index: number) {
    return {
      queryKey: [...scope.queryKey, id, 'portfolio-rows', ...queryKey, index],
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const target = await scope.enter(id);
        return load({ ...target.request, signal }, index, pageSize);
      },
    };
  }
  const first = useQueries({
    queries: members.map((a) => query(a.apartmentId, 1)),
  });
  const more = members.flatMap(({ apartmentId: id }, i) => {
    const count = paged
      ? Math.min(page, Math.ceil((first[i].data?.total ?? 0) / pageSize))
      : 1;
    return Array.from({ length: Math.max(0, count - 1) }, (_, index) => ({
      id,
      index: index + 2,
    }));
  });
  const extra = useQueries({
    queries: more.map(({ id, index }) => query(id, index)),
  });
  const sources = [
    ...first.map((result, i) => ({ id: members[i].apartmentId, result })),
    ...extra.map((result, i) => ({ id: more[i].id, result })),
  ];
  const failed = sources.filter((s) => s.result.isError);
  const loading = sources.some((s) => s.result.isPending);
  const total = first.reduce((n, r) => n + (r.data?.total ?? 0), 0);
  const current = Math.min(page, Math.max(1, Math.ceil(total / pageSize)));
  const rows = sources
    .flatMap(({ id, result }) =>
      (result.isSuccess ? result.data.items : []).map((item) => ({ id, item })),
    )
    .sort((a, b) => compare(a.item, b.item) || a.id.localeCompare(b.id))
    .slice((current - 1) * pageSize, current * pageSize);
  function go(next: number) {
    setPosition({ criteria, page: next });
  }
  function open(id: string) {
    choose(false);
    action?.open(id);
  }
  if (!members.length)
    return (
      <Notice
        message={
          apt
            ? '该公寓不在当前公寓组合中或无权查看'
            : '当前公寓组合没有可查看的公寓'
        }
      />
    );
  return (
    <Flex direction="column" gap="card-gap">
      <Flex align="center" justify="space-between" gap="sm" wrap>
        {!apt && scope.apartments.length > 1 ? (
          <Choice
            autoWidth
            label="筛选公寓"
            value={filter}
            onChange={setFilter}
            options={[
              { value: '', label: '全部公寓' },
              ...scope.apartments.map((a) => ({
                value: a.apartmentId,
                label: label(a.apartmentId),
              })),
            ]}
          />
        ) : apartmentShown && apt ? null : (
          <strong>{label(members[0].apartmentId)}</strong>
        )}
        {action && writable.length > 0 && (
          <Button
            icon="Add"
            onClick={() =>
              writable.length === 1
                ? open(writable[0].apartmentId)
                : choose(true)
            }
          >
            {action.title}
          </Button>
        )}
      </Flex>
      <small aria-live="polite">
        {!apt && `${selection.name} · ${members.length} 栋 · `}
        {failed.length
          ? '汇总不完整'
          : loading
            ? '正在汇总…'
            : '共 ' + total + ' 条'}
      </small>
      {!failed.length &&
        !loading &&
        rows.length > 0 &&
        pageSummary?.(
          rows.map((r) => r.item),
          total,
        )}
      {failed.length > 0 && (
        <Notice
          message={
            Array.from(new Set(failed.map((s) => label(s.id)))).join('、') +
            ' 读取失败，当前列表可能不完整。'
          }
          busy={failed.some((s) => s.result.isFetching)}
          retry={() => failed.forEach((s) => void s.result.refetch())}
        />
      )}
      {!loading &&
        rows.map(({ id, item }) => (
          <Fragment key={id + ':' + item.id}>
            {children(id, item, label(id))}
          </Fragment>
        ))}
      {!loading && !failed.length && (
        <Pager page={current} size={pageSize} total={total} onPageChange={go} />
      )}
      {failed.length > 0 && current > 1 && (
        <Button appearance="link" onClick={() => go(1)}>
          返回第一页
        </Button>
      )}
      {choosing && action && (
        <Drawer
          title={action.title + ' · 选择公寓'}
          onClose={() => choose(false)}
        >
          <Card>
            <ApartmentChoices items={writable} onSelect={open} />
          </Card>
        </Drawer>
      )}
    </Flex>
  );
}
