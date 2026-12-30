import { visitsEnabled } from '../../features';
import {
  compareFloors,
  floorName,
} from '../../components/business/Picker/roomSelection';
import { useState } from 'react';
import { OriginalRecord, type RecordSelection } from './OriginalRecord';
import { CheckoutQueue } from './CheckoutQueue';
import { type LeasePanel } from './leasePanels';
import { useQueries } from '@tanstack/react-query';
import { useVisits } from './useVisits';
import { readDirectory, visitRecords } from './readDirectory';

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
  SearchField,
  Card,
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
  direct?: boolean;
  category?: string;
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
  const [record, inspect] = useState<RecordSelection>();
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
  const selected = apartments.filter((a) => !apt || a.apartmentId === apt);
  const manage = selected.some((a) => can(a.apartmentId, 'lease:manage'));
  const direct = checkout && manage && !!filter.direct;
  const archive = view === 'archive';
  const showVisits = visitsEnabled && archive && !apt;
  const visits = useVisits(showVisits);
  const results = useQueries({
    queries: selected
      .filter((a) => !direct || can(a.apartmentId, 'lease:manage'))
      .map(({ apartmentId: id, name }) => ({
        queryKey: [
          ...scope.queryKey,
          'lease-directory',
          view,
          id,
          today,
          direct,
        ],
        queryFn: async ({ signal }: { signal: AbortSignal }) => {
          const request = { ...(await scope.enter(id)).request, signal };
          const apartment = label(id, name);
          return readDirectory({
            view,
            can,
            id,
            apartment,
            name,
            request,
            today,
            direct,
          });
        },
      })),
  });
  const tomorrow = shiftDay(today, 1);
  const rows = results
    .flatMap((q) => q.data ?? [])
    .concat(showVisits ? visitRecords(visits.data?.items ?? []) : [])
    .filter(
      (r) =>
        (!item || r.checkoutId === item) &&
        (!archive ||
          !filter.category ||
          (r.original?.kind ?? 'lease') === filter.category ||
          (filter.category === 'payment' && r.original?.kind === 'refund')) &&
        [
          r.title,
          people ? r.group : undefined,
          r.detail,
          r.date,
          r.apartment,
          r.ref,
          r.original?.row.id,
          r.original && r.original.kind !== 'checkout'
            ? r.original.row.note
            : undefined,
        ]
          .join(' ')
          .toLowerCase()
          .includes(keyword.trim().toLowerCase()) &&
        (!checkout ||
          direct ||
          range === 'all' ||
          (range === 'week'
            ? r.date >= today && r.date <= shiftDay(today, 6)
            : r.date === (range === 'today' ? today : tomorrow))),
    );
  rows.sort((a, b) =>
    checkout
      ? a.date.localeCompare(b.date)
      : people
        ? a.apartment.localeCompare(b.apartment, 'zh-CN') ||
          (a.group === b.group ? 0 : a.group === '租客' ? -1 : 1) ||
          compareFloors(
            String(a.floor ?? '未分层'),
            String(b.floor ?? '未分层'),
          ) ||
          a.title.localeCompare(b.title, 'zh-CN', { numeric: true })
        : extra
          ? (a.group ?? '钥匙').localeCompare(b.group ?? '钥匙', 'zh-CN')
          : b.date.localeCompare(a.date),
  );
  function emptyMessage() {
    if (!selected.length) return '当前范围没有可查看的公寓';
    if (view === 'handoverLog') {
      const scopeName = apt ? label(apt) : '全部公寓';
      if (keyword.trim()) return scopeName + ' · 没有匹配的交接单';
      if (item) return scopeName + ' · 当前范围内未找到指定交接单';
      return (
        scopeName +
        ' · 暂无交接单。办理租客退房或房东退租交接后，结算单会显示在这里。'
      );
    }
    if (people)
      return keyword.trim() ? '没有匹配的联系人' : '暂无租客或房东联系人';
    if (keyword.trim()) return '没有匹配的记录';
    if (archive) return '暂无办理记录';
    if (!checkout) return '暂无记录';
    if (direct) return '暂无可直接退房的租约';
    return range === 'all' ? '暂无退房预约' : '所选日期没有退房预约';
  }
  return (
    <Flex direction="column" gap="card-gap">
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
      {checkout && (
        <CheckoutQueue filter={filter} manage={manage} update={update} />
      )}
      {archive && (
        <Choice
          label="记录类型"
          value={filter.category ?? ''}
          onChange={(category) => update({ ...filter, category })}
          options={[
            { value: '', label: '全部办理记录' },
            { value: 'lease', label: '合同与交接计划' },
            { value: 'payment', label: '收款与退款' },
            { value: 'booking', label: '预订与定金' },
            ...(visitsEnabled ? [{ value: 'visit', label: '带看' }] : []),
            { value: 'deposit', label: '押金变动' },
            { value: 'checkout', label: '交接结算' },
          ]}
        />
      )}
      <Flex align="center" gap="sm" wrap>
        <SearchField
          aria-label={people ? '查找联系人' : '搜索' + directories[view]}
          className="tw:flex-1 tw:min-w-0 tw:basis-40"
          placeholder={
            people
              ? '搜索姓名、电话、公寓或房号'
              : archive
                ? '搜索对象、日期或编号'
                : direct
                  ? '搜索公寓、姓名或房号'
                  : '搜索公寓、姓名、房号或日期'
          }
          value={keyword}
          onChange={(value) => update({ ...filter, keyword: value })}
        />
        <Choice
          compact
          label="公寓"
          value={apt}
          onChange={(apt) =>
            update({
              ...filter,
              apt,
              direct: direct && (!apt || can(apt, 'lease:manage')),
            })
          }
          options={[
            { value: '', label: '全部公寓' },
            ...apartments.map((a) => ({
              value: a.apartmentId,
              label: label(a.apartmentId, a.name),
            })),
          ]}
        />
      </Flex>
      {record && (
        <OriginalRecord record={record} back={() => inspect(undefined)} />
      )}
      {showVisits && visits.error && (
        <Notice error={visits.error} retry={() => void visits.refetch()} />
      )}
      {((showVisits && visits.isPending) ||
        results.some((q) => q.isPending)) && (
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
      {!rows.length &&
        (!showVisits || visits.isSuccess) &&
        results.every((q) => q.isSuccess) && (
          <>
            <Empty>{emptyMessage()}</Empty>
            {checkout && !direct && manage && (
              <Button
                appearance="soft"
                onClick={() =>
                  update({ ...filter, direct: true, range: 'all' })
                }
              >
                从在租租约办理退房
              </Button>
            )}
          </>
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
                ? [
                    r.apartment,
                    r.group,
                    r.group === '租客'
                      ? floorName(String(r.floor ?? '未分层'))
                      : undefined,
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : r.date.slice(0, 10),
        ),
        ([heading, group]) => (
          <Flex key={heading} direction="column" gap="sm">
            {heading && (
              <h3>
                {heading} · {group.length}{' '}
                {checkout ? '份' : people ? '人' : '条'}
              </h3>
            )}
            <Card flush>
              {group.map((r, i) => (
                <ListRow
                  key={i}
                  title={r.title}
                  description={
                    <>
                      {archive && r.date.length > 10 && (
                        <span className="tw:tabular-nums">
                          {r.date.slice(11, 16)} ·{' '}
                        </span>
                      )}
                      {r.detail}
                    </>
                  }
                  tail={
                    checkout ? (
                      direct ? (
                        '办理退房'
                      ) : (
                        <span className="tw:tabular-nums">
                          {r.date}
                          <small className="tw:block">
                            {r.panel ? '可结算' : '查看租约'}
                          </small>
                        </span>
                      )
                    ) : (
                      r.tail
                    )
                  }
                  onClick={() => {
                    if (r.original) inspect({ ...r, original: r.original });
                    else if (r.lease && can(r.id, 'lease:view'))
                      select(
                        {
                          id: r.lease,
                          apartmentId: r.id,
                          eventAt:
                            r.panel === 'history' ? r.instant : undefined,
                        },
                        r.panel,
                      );
                    else if (r.path) void navigate(r.path);
                  }}
                />
              ))}
            </Card>
          </Flex>
        ),
      )}
    </Flex>
  );
}
