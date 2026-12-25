import { type LeasePanel } from './leasePanels';
import { useQueries } from '@tanstack/react-query';
import { readDirectory } from './readDirectory';

import { useNavigate, useSearchParams } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import { Notice } from '../../components/business';
import {
  Button,
  Choice,
  Empty,
  Flex,
  ListRow,
  LoadingState,
  Note,
  SearchField,
  Segments,
  shiftDay,
} from '../../components/ui';

import type { LeaseSelection } from './LeaseDetails';

export const directories = {
  people: '通讯录',
  archive: '办理记录',
  handoverLog: '交接结算单',
  CHECKOUT: '退房结算',
  extraBonds: '房东与钥匙押金',
  bondLog: '押金变动记录',
};
export type DirectoryKey = keyof typeof directories;
export type DirectoryFilter = {
  apt: string;
  keyword: string;
  range: 'all' | 'today' | 'tomorrow' | 'week';
};
/** 只请求当前入口有权读取的公寓和业务，合并前保留各条记录的归属。 */
export function LeaseDirectory({
  view,
  today,
  select,
  filter,
  update,
}: {
  filter: DirectoryFilter;
  update: (value: DirectoryFilter) => void;
  view: DirectoryKey;
  today: string;
  select: (row: LeaseSelection, panel?: LeasePanel) => void;
}) {
  const { can, scope, label } = useScope();
  const navigate = useNavigate();
  const { apt, keyword, range } = filter;
  const [params, setParams] = useSearchParams();
  const item = view === 'handoverLog' ? params.get('item') : null;
  const checkout = view === 'CHECKOUT';
  const people = view === 'people';

  const extra = view === 'extraBonds';
  const deposits = extra || view === 'bondLog';
  const apartments = scope.apartments.filter(({ apartmentId: id }) =>
    deposits
      ? can(id, 'deposit:view') || can(id, 'master_lease:view')
      : can(id, 'lease:view') ||
        (people && can(id, 'landlord:view')) ||
        (view === 'handoverLog' && can(id, 'master_lease:view')),
  );
  const results = useQueries({
    queries: apartments
      .filter((a) => !apt || apt === a.apartmentId)
      .map(({ apartmentId: id, name }) => ({
        queryKey: [...scope.queryKey, 'lease-directory', view, id, today],
        queryFn: async ({ signal }: { signal: AbortSignal }) => {
          const request = { ...(await scope.enter(id)).request, signal };
          const apartment = label(id, name);
          return readDirectory({ view, can, id, apartment, request, today });
        },
      })),
  });
  const tomorrow = shiftDay(today, 1);
  const rows = results
    .flatMap((q) => q.data ?? [])
    .filter(
      (r) =>
        (!item || r.checkoutId === item) &&
        [r.title, r.detail, r.date, r.apartment]
          .join(' ')
          .includes(keyword.trim()) &&
        (!checkout ||
          range === 'all' ||
          (range === 'week'
            ? r.date >= today && r.date <= shiftDay(today, 6)
            : r.date === (range === 'today' ? today : tomorrow))),
    );
  rows.sort((a, b) =>
    checkout
      ? a.date.localeCompare(b.date)
      : people || extra
        ? (a.group ?? '钥匙').localeCompare(b.group ?? '钥匙', 'zh-CN')
        : b.date.localeCompare(a.date),
  );
  return (
    <>
      {item && (
        <Button
          appearance="soft"
          onClick={() => {
            params.delete('item');
            setParams(params, { replace: true });
          }}
        >
          查看全部交接单
        </Button>
      )}
      <Flex align="center" gap="sm">
        <SearchField
          className="tw:flex-1"
          placeholder={
            people ? '搜索姓名、电话、公寓或房号' : '搜索公寓、姓名、房号或日期'
          }
          value={keyword}
          onChange={(value) => update({ ...filter, keyword: value })}
        />
        <Choice
          compact
          label="公寓"
          value={apt}
          onChange={(apt) => update({ ...filter, apt })}
          options={[
            { value: '', label: '全部公寓' },
            ...apartments.map((a) => ({
              value: a.apartmentId,
              label: label(a.apartmentId, a.name),
            })),
          ]}
        />
      </Flex>
      {checkout && (
        <>
          <Segments
            label="计划退房日期"
            value={range}
            items={[
              { value: 'all', label: '全部' },
              { value: 'today', label: '今天' },
              { value: 'tomorrow', label: '明天' },
              { value: 'week', label: '近7天' },
            ]}
            onChange={(range) => update({ ...filter, range })}
          />
          <Note>可选租约 · {rows.length} 份</Note>
        </>
      )}
      {results.some((q) => q.isPending) && (
        <LoadingState>正在读取…</LoadingState>
      )}
      {results.map(
        (q, i) =>
          q.error && (
            <Notice
              key={i}
              error={q.error}
              busy={q.isFetching}
              retry={() => void q.refetch()}
            />
          ),
      )}
      {!rows.length && results.every((q) => q.isSuccess) && (
        <Empty>{view === 'archive' ? '暂无办理记录' : '暂无记录'}</Empty>
      )}
      {Array.from(
        Map.groupBy(rows, (r) =>
          checkout
            ? r.apartment +
              ' · ' +
              (r.floor == null ? '未分层' : r.floor + ' 层')
            : extra
              ? (r.group ?? '持有钥匙押金')
              : people
                ? ''
                : r.date.slice(0, 10),
        ),
        ([heading, group]) => (
          <div key={heading}>
            {heading && (
              <h3>
                {heading} · {group.length} {checkout ? '份' : '条'}
              </h3>
            )}
            {group.map((r, i) => (
              <ListRow
                key={i}
                title={r.title}
                description={r.detail}
                tail={checkout ? '退房 ' + r.date : r.tail}
                onClick={() => {
                  if (r.lease && can(r.id, 'lease:view'))
                    select({ id: r.lease, apartmentId: r.id }, r.panel);
                  else if (r.path) void navigate(r.path);
                }}
              />
            ))}
          </div>
        ),
      )}
    </>
  );
}
