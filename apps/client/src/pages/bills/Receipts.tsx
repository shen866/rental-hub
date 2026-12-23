import {
  ledgerControllerFlows,
  type PaymentMethod,
} from '@rental-hub/api-client';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import { useScope } from '../../auth/useScope';
import { methods, Notice } from '../../components/business';
import { Button, Card, Drawer, Empty, Flex, Grid } from '../../components/ui';
import { money } from '../../lib/money';
import { Manual } from '../expenses/Manual';
import { BillFilter, type BillRange } from './BillFilter';
import { FlowList } from './FlowList';
import { FlowRow } from './FlowRow';
import { FlowTools } from './FlowTools';
import { FlowDetail } from './FlowDetail';

function monthRange(day: string, offset = 0) {
  const d = new Date(day.slice(0, 7) + '-01T00:00:00Z');
  d.setUTCMonth(d.getUTCMonth() + offset);
  const from = d.toISOString().slice(0, 10);
  d.setUTCMonth(d.getUTCMonth() + 1, 0);
  return { from, to: d.toISOString().slice(0, 10), kind: '全部' };
}
const size = 30;
/** 各栋仅翻取尚未读完的一页。合并后每次最多展示已确定顺序的前 N 行。 */
export default function Receipts({ today }: { today: string }) {
  const { scope, can, label } = useScope();
  const [query, search] = useState('');
  const [kind, choose] = useState('全部收支');
  const [range, filter] = useState<BillRange>(monthRange(today));
  const [editing, edit] = useState(false);
  const [selected, select] = useState<string>();
  const managers = scope.apartments.filter((a) =>
    can(a.apartmentId, 'expense:manage'),
  );
  const [expense, add] = useState('');
  const apartments = scope.apartments.filter(
    (a) => !range.building || range.building === a.apartmentId,
  );
  const ids = apartments.map((a) => a.apartmentId);
  const read = useInfiniteQuery({
    queryKey: [...scope.queryKey, 'cashFlows', ids, range, kind, query.trim()],
    initialPageParam: { page: 1, ids },
    queryFn: async ({ signal, pageParam }) =>
      Promise.all(
        pageParam.ids.map(async (id) => {
          const name = label(id);
          try {
            const request = { ...(await scope.enter(id)).request, signal };
            const { data } = await ledgerControllerFlows(
              {
                from: range.from,
                to: range.to,
                page: pageParam.page,
                pageSize: size,
                keyword: name.includes(query.trim()) ? '' : query.trim(),
                direction:
                  kind === '收入' || kind === '支出' ? kind : undefined,
                kind: range.transaction || undefined,
                method:
                  range.kind === '全部'
                    ? undefined
                    : (Object.keys(methods).find(
                        (k) => methods[k as PaymentMethod] === range.kind,
                      ) ?? 'NONE'),
              },
              request,
            );
            return { id, name, data };
          } catch {
            return { id, name, data: null };
          }
        }),
      ),
    getNextPageParam: (last, pages) => {
      const next = last
        .filter((r) => r.data && r.data.total > size * pages.length)
        .map((r) => r.id);
      return next.length ? { page: pages.length + 1, ids: next } : undefined;
    },
  });
  const pages = read.data?.pages ?? [];
  const first = pages[0] ?? [];
  const failed = pages.flat().filter((r) => !r.data);
  const sum = (k: 'income' | 'expense' | 'total') =>
    first.reduce((n, r) => n + (r.data?.[k] ?? 0), 0);
  const income = sum('income'),
    out = sum('expense'),
    total = sum('total');
  const all = pages
    .flat()
    .flatMap(
      ({ id, name, data }) =>
        data?.items.map((row) => ({
          id,
          name,
          row: {
            ...row,
            method: methods[row.method as PaymentMethod] ?? '未指定',
          },
          key: [id, row.id, row.kind].join('/'),
          date: new Date(Date.parse(row.at) + 28800000)
            .toISOString()
            .slice(0, 10),
        })) ?? [],
    )
    .sort(
      (a, b) =>
        Date.parse(b.row.at) - Date.parse(a.row.at) ||
        b.row.id.localeCompare(a.row.id),
    );
  const [visible, limit] = useState(size);
  const rows = all.slice(0, visible);
  const detail = rows.find((r) => r.key === selected);
  function reset() {
    filter(monthRange(today));
    search('');
    choose('全部收支');
    limit(size);
  }
  function shift(offset: number) {
    filter({ ...range, ...monthRange(range.from, offset), kind: range.kind });
    limit(size);
  }
  return (
    <>
      <FlowTools
        query={query}
        search={(v) => {
          search(v);
          limit(size);
        }}
        kind={kind}
        choose={(v) => {
          choose(v);
          limit(size);
        }}
        edit={() => edit(true)}
        filtered={
          !!(
            range.building ||
            range.transaction ||
            range.kind !== '全部' ||
            range.from !== monthRange(today).from ||
            range.to !== monthRange(today).to
          )
        }
        add={managers.length ? () => add(managers[0].apartmentId) : undefined}
      />
      <Flex align="center" justify="space-between">
        <Button appearance="link" onClick={() => shift(-1)}>
          上一月
        </Button>
        <b>
          {range.from} 至 {range.to}
        </b>
        <Button appearance="link" onClick={() => shift(1)}>
          下一月
        </Button>
      </Flex>
      {failed.length ? (
        <Card stack>
          <strong role="alert">流水不完整 · 暂不显示合计</strong>
          {failed.map((f) => (
            <Notice
              key={f.id}
              message={f.name + ' 加载失败'}
              busy={read.isFetching}
              retry={() => void read.refetch()}
            />
          ))}
        </Card>
      ) : read.isPending ? (
        <Notice message="正在读取流水…" />
      ) : read.error ? (
        <Notice error={read.error} retry={() => void read.refetch()} />
      ) : (
        <Card stack>
          <Grid columns={3}>
            <div>
              收入
              <strong className="tw:block tw:text-income-fg tw:wrap-anywhere">
                {money(income)}
              </strong>
            </div>
            <div>
              支出
              <strong className="tw:block tw:text-error-fg tw:wrap-anywhere">
                {money(out)}
              </strong>
            </div>
            <div>
              净额
              <strong className="tw:block tw:wrap-anywhere">
                {money(income - out)}
              </strong>
            </div>
          </Grid>
          <small>共 {total} 笔 · 含押金 · 按实际收付日</small>
        </Card>
      )}
      <FlowList>
        {rows.map(({ key, name, date, row }, i) => (
          <Fragment key={key}>
            {rows[i - 1]?.date !== date && (
              <h3 className="tw:p-card-pad">{date}</h3>
            )}
            <FlowRow
              title={[row.title, row.kind, row.method]
                .filter(Boolean)
                .join(' · ')}
              apartment={name}
              date={new Date(row.at).toLocaleTimeString('zh-CN', {
                timeZone: 'Asia/Shanghai',
              })}
              income={row.amount > 0}
              amount={money(row.amount)}
              open={() => select(key)}
            />
          </Fragment>
        ))}
        {!rows.length && !read.isPending && !failed.length && (
          <Empty>
            暂无匹配流水
            <Button appearance="link" onClick={reset}>
              重置筛选
            </Button>
          </Empty>
        )}
      </FlowList>
      {!failed.length && visible < total && (
        <Button
          disabled={read.isFetching}
          onClick={() => {
            if (read.hasNextPage && visible >= pages.length * size)
              void read.fetchNextPage().then(() => limit(visible + size));
            else limit(visible + size);
          }}
        >
          加载更多
        </Button>
      )}
      {editing && (
        <BillFilter
          today={today}
          flow={scope.apartments.map((a) => ({
            value: a.apartmentId,
            label: label(a.apartmentId),
          }))}
          fees={[]}
          range={range}
          close={() => edit(false)}
          apply={(v) => {
            if (v) filter(v);
            else reset();
            limit(size);
            edit(false);
          }}
        />
      )}
      {detail && (
        <FlowDetail
          key={detail.key}
          id={detail.id}
          row={detail.row}
          close={() => select(undefined)}
        />
      )}
      {expense && can(expense, 'expense:manage') && (
        <Drawer grouped title="登记支出" onClose={() => add('')}>
          <Manual choose={add} id={expense} done={() => add('')} />
        </Drawer>
      )}
    </>
  );
}
