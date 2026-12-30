import { Fragment, useState } from 'react';
import { useScope } from '../../auth/useScope';
import { ListEmpty, Notice } from '../../components/business';
import {
  Button,
  Card,
  Drawer,
  Flex,
  Grid,
  LoadingState,
} from '../../components/ui';
import { monthLabel } from '../../lib/today';
import { money } from '../../lib/money';
import { Manual } from '../expenses/Manual';
import { BillFilter, type BillRange } from './BillFilter';
import { FlowList } from './FlowList';
import { FlowRow } from './FlowRow';
import { FlowTools } from './FlowTools';
import { FlowDetail } from './FlowDetail';
import { useCashFlows, flowPageSize } from './useCashFlows';

function monthRange(day: string, offset = 0) {
  const d = new Date(day.slice(0, 7) + '-01T00:00:00Z');
  d.setUTCMonth(d.getUTCMonth() + offset);
  const from = d.toISOString().slice(0, 10);
  d.setUTCMonth(d.getUTCMonth() + 1, 0);
  return { from, to: d.toISOString().slice(0, 10), kind: '' };
}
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
  // 支出、预订和退租流水由服务端按来源单独授权，缺少其中一项时标明合计范围。
  const limited = scope.apartments.some(
    ({ apartmentId: id }) =>
      (!range.building || range.building === id) &&
      (!can(id, 'expense:view') ||
        !can(id, 'master_lease:view') ||
        !(can(id, 'lease:view') || can(id, 'lease:manage'))),
  );
  const [expense, add] = useState('');
  const { read, loadedPages, failed, income, out, total, all } = useCashFlows(
    range,
    kind,
    query,
  );
  const [visible, limit] = useState(flowPageSize);
  const calendarMonth = monthRange(range.from);
  const fullMonth =
    range.from === calendarMonth.from && range.to === calendarMonth.to;
  const currentMonth = monthRange(today);
  const constrained = !!(range.building || range.transaction || range.kind);
  const filtered =
    constrained ||
    range.from !== currentMonth.from ||
    range.to !== currentMonth.to;
  const narrowed =
    constrained || !fullMonth || !!query.trim() || kind !== '全部收支';
  const rows = all.slice(0, visible);
  const detail = rows.find((r) => r.key === selected);
  function reset() {
    filter(monthRange(today));
    search('');
    choose('全部收支');
    limit(flowPageSize);
  }
  function shift(offset: number) {
    filter({ ...range, ...monthRange(range.from, offset), kind: range.kind });
    limit(flowPageSize);
  }
  function searchFlows(v: string) {
    search(v);
    limit(flowPageSize);
  }
  function chooseKind(v: string) {
    choose(v);
    limit(flowPageSize);
  }
  function loadMore() {
    if (read.hasNextPage && visible >= loadedPages * flowPageSize)
      void read.fetchNextPage().then(() => limit(visible + flowPageSize));
    else limit(visible + flowPageSize);
  }
  function applyFilters(v?: BillRange) {
    if (v) filter(v);
    else reset();
    limit(flowPageSize);
    edit(false);
  }
  return (
    <>
      <FlowTools
        query={query}
        search={searchFlows}
        kind={kind}
        choose={chooseKind}
        edit={() => edit(true)}
        filtered={filtered}
        add={managers.length ? () => add(managers[0].apartmentId) : undefined}
      />
      <Flex align="center" justify="space-between">
        <Button
          appearance="link"
          className="tw:shrink-0 tw:whitespace-nowrap"
          onClick={() => shift(-1)}
        >
          上一月
        </Button>
        <b className="tw:text-center tw:tabular-nums tw:max-phone-wide:text-label">
          {fullMonth ? (
            monthLabel(range.from.slice(0, 7))
          ) : (
            <>
              <span className="tw:whitespace-nowrap">{range.from}</span> 至{' '}
              <span className="tw:whitespace-nowrap">{range.to}</span>
            </>
          )}
        </b>
        <Button
          appearance="link"
          className="tw:shrink-0 tw:whitespace-nowrap"
          onClick={() => shift(1)}
        >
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
        <LoadingState>正在读取流水…</LoadingState>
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
          {limited && <small>仅汇总当前岗位可查看的流水</small>}
        </Card>
      )}
      <FlowList>
        {rows.map(({ key, name, date, row }, i) => (
          <Fragment key={key}>
            {rows[i - 1]?.date !== date && (
              <h3 className="tw:p-card-pad">{date}</h3>
            )}
            <FlowRow
              title={[name, row.title?.split(' · ')[0]]
                .filter(Boolean)
                .join(' · ')}
              detail={[
                row.title?.split(' · ').slice(1).join(' · '),
                row.kind,
                row.method,
              ]
                .filter(Boolean)
                .join(' · ')}
              date={new Date(row.at).toLocaleTimeString('zh-CN', {
                timeZone: 'Asia/Shanghai',
              })}
              income={row.amount > 0}
              amount={money(row.amount)}
              open={() => select(key)}
            />
          </Fragment>
        ))}
        {!rows.length && read.isSuccess && !failed.length && (
          <ListEmpty
            message={
              narrowed
                ? '暂无匹配流水'
                : filtered
                  ? '该月暂无收支流水'
                  : '本月暂无收支流水'
            }
            reset={narrowed || filtered ? reset : undefined}
          />
        )}
      </FlowList>
      {read.isSuccess && !failed.length && visible < total && (
        <Button disabled={read.isFetching} onClick={loadMore}>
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
          apply={applyFilters}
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
