import { FormChoice } from '../../components/ui/FormPanels';
import { Button } from '../../components/ui/Controls';
import { FieldPair, CardGrid, Card } from '../../components/ui/Layout';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQueries, useMutation } from '@tanstack/react-query';
import {
  ledgerControllerJournal,
  ledgerControllerExportJournal,
  leasesControllerGetById,
  bookingsControllerList,
  type MonthlyJournalDto,
  type JournalEntryDto,
  type ApartmentPeriodResultDto,
} from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import { useRead, Pager, today } from '../operations/forms';
import CashRecovery from '../bills/CashRecovery';
import { BillDetail, PaymentDetail } from '../bills/Details';
import { ExpenseDetail } from '../expenses/Expenses';
import { ContractDetail } from '../master-leases/Contracts';
import { money } from '../../lib/money';
import Drawer from '../../components/ui/Drawer';
import Notice from '../../components/ui/Notice';

const columns = {
  到期应收: (r: ApartmentPeriodResultDto) => r.billProgress.receivable,
  到期应付: (r: ApartmentPeriodResultDto) => r.billProgress.payable,
  经营实收: (r: ApartmentPeriodResultDto) => r.received,
  经营实付: (r: ApartmentPeriodResultDto) => r.paid,
  租客押金: (r: ApartmentPeriodResultDto) => r.tenantDepositNet,
  房东押金: (r: ApartmentPeriodResultDto) => r.landlordDepositNet,
};
const metrics = {
  ...columns,
  账期应收: (r: ApartmentPeriodResultDto) => r.receivable,
  账期应付: (r: ApartmentPeriodResultDto) => r.payable,
  经营毛利: (r: ApartmentPeriodResultDto) => r.grossProfit,
  空置损失: (r: ApartmentPeriodResultDto) => r.vacancyCost,
  水电差价: (r: ApartmentPeriodResultDto) => r.utilityDiff,
  核销损失: (r: ApartmentPeriodResultDto) => r.writeOffLoss,
};
const cents = (n: number) => Math.round(n * 100);
/** 逐项以分复算，缺少汇总、金额或出现未知口径时停止对账。 */
function agrees({ totals, entries }: MonthlyJournalDto) {
  if (
    !totals?.billProgress ||
    !Array.isArray(entries) ||
    entries.some(
      (e) => !Object.hasOwn(columns, e.category) || !Number.isFinite(e.amount),
    )
  )
    return false;
  return Object.entries(columns).every(
    ([key, read]) =>
      Number.isFinite(read(totals)) &&
      entries.reduce(
        (sum, r) => sum + (r.category === key ? cents(r.amount) : 0),
        0,
      ) === cents(read(totals)),
  );
}
function sum(
  rows: ApartmentPeriodResultDto[],
  read: (r: ApartmentPeriodResultDto) => number,
) {
  return rows.some((r) => read(r) == null)
    ? null
    : rows.reduce((n, r) => n + cents(read(r)), 0) / 100;
}
function csvCell(value: string) {
  return (
    '"' +
    (/^[\s]*[=+@-]/.test(value) && !/^-[0-9]+(\.[0-9]+)?$/.test(value)
      ? "'"
      : '') +
    value.replaceAll('"', '""') +
    '"'
  );
}
/** 保留组合、单栋与筛选维度，原单标识只来自本次授权返回值。 */
function download(
  period: string,
  journals: MonthlyJournalDto[],
  category: string,
) {
  const table = [
    [
      '账期',
      '公寓',
      '公寓编号',
      '类别',
      '日期',
      '金额（元）',
      '来源单据',
      '流水编号',
    ],
  ];
  for (const j of journals) {
    const prefix = [period, j.totals.apartmentName, j.totals.apartmentId];
    for (const [name, read] of Object.entries(metrics))
      table.push([
        ...prefix,
        '汇总 · ' + name,
        '',
        read(j.totals)?.toFixed(2) ?? '缺失',
        '',
        '',
      ]);
    for (const e of j.entries)
      if (!category || category === e.category)
        table.push([
          ...prefix,
          e.category,
          e.day,
          e.amount.toFixed(2),
          e.sourceId ?? '',
          e.transactionId ?? '',
        ]);
  }
  for (const [name, read] of Object.entries(metrics))
    table.push([
      period,
      '所选合计',
      '',
      '汇总 · ' + name,
      '',
      sum(
        journals.map((j) => j.totals),
        read,
      )?.toFixed(2) ?? '缺失',
      '',
      '',
    ]);
  const csv =
    '\uFEFF' + table.map((row) => row.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(
    new Blob([csv], { type: 'text/csv;charset=utf-8' }),
  );
  const link = document.createElement('a');
  link.download = '经营月报-' + period + '-' + (category || '全部') + '.csv';
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
type Entry = JournalEntryDto & { id: string; name: string };
/** 原单抽屉与报表共享权限绑定；下钻不会重置账期、筛选或页码。 */
function Source({ entry }: { entry: Entry }) {
  const { id, sourceType, sourceId } = entry;
  const [fee, select] = useState('');
  const [expense, change] = useState(sourceId);
  const lease = useRead(
    id,
    ['leaseSource', sourceId],
    (r) => leasesControllerGetById(sourceId, r),
    sourceType === 'lease',
  );
  const booking = useRead(
    id,
    ['bookingSource', sourceId],
    (r) => bookingsControllerList({ bookingId: sourceId }, r),
    sourceType === 'booking',
  );
  if (fee || sourceType === 'bill')
    return (
      <BillDetail
        id={id}
        key={fee || sourceId}
        item={fee || sourceId}
        inspect={select}
      />
    );
  if (sourceType === 'payment')
    return <PaymentDetail id={id} item={sourceId} inspect={select} />;
  if (sourceType === 'expense')
    return (
      <ExpenseDetail id={id} key={expense} item={expense} inspect={change} />
    );
  if (sourceType === 'master')
    return <ContractDetail id={id} item={sourceId} />;
  if (lease.error || booking.error)
    return <Notice error={lease.error ?? booking.error} />;
  const b = booking.data?.items[0];
  return (
    <>
      {lease.data && (
        <>
          <h3>
            {lease.data.ref} · {lease.data.room.roomNo} ·{' '}
            {lease.data.tenant.name}
          </h3>
          {lease.data.deposits.map((d) => (
            <p key={d.id}>
              已收 {money(d.paidAmount)} · 已退 {money(d.refundedAmount)} · 抵扣{' '}
              {money(d.deductedAmount)}
            </p>
          ))}
        </>
      )}
      {b && (
        <p>
          {b.roomLabel} · {b.contactName} · 定金 {money(b.depositAmount)}
        </p>
      )}
      <small>原单 {sourceId}</small>
    </>
  );
}
/** 每栋独立加载，缺失或复算不符不生成合计。导出时再次校验权限和快照。 */
export default function Ledger() {
  const { scope, label, can, refresh } = useScope();
  const [params, set] = useSearchParams();
  const period = params.get('period') ?? today().slice(0, 7);
  const apt = params.get('apt') ?? '';
  const category =
    Object.keys(columns).find((k) => k === params.get('category')) ?? '';
  const [page, go] = useState(1);
  const [entry, open] = useState<Entry>();
  const apartments = scope.apartments.filter(
    (a) => !apt || apt === a.apartmentId,
  );
  function filter(key: string, value: string) {
    go(1);
    if (value) params.set(key, value);
    else params.delete(key);
    set(params, { replace: true });
  }
  const queries = useQueries({
    queries: apartments.map((a) => ({
      queryKey: [...scope.queryKey, a.apartmentId, 'journal', period],
      retry: false,
      queryFn: async ({ signal }: { signal: AbortSignal }) =>
        (
          await ledgerControllerJournal(
            { period },
            { ...(await scope.enter(a.apartmentId)).request, signal },
          )
        ).data,
    })),
  });
  const missing = queries.flatMap((q, i) =>
    q.isError || (q.data && !agrees(q.data))
      ? [label(apartments[i].apartmentId, apartments[i].name)]
      : [],
  );
  const journals = queries.flatMap((q) =>
    q.data && !q.error && agrees(q.data) ? [q.data] : [],
  );
  const totals = journals.map((j) => j.totals);
  const ready =
    !!apartments.length &&
    journals.length === apartments.length &&
    !queries.some((q) => q.isFetching);
  const entries = journals
    .flatMap((j) =>
      j.entries.map((e) => ({
        ...e,
        id: j.totals.apartmentId,
        name: label(j.totals.apartmentId, j.totals.apartmentName),
      })),
    )
    .filter((e) => !category || category === e.category)
    .sort((a, b) => b.day.localeCompare(a.day));
  const allowed = apartments.every((a) => can(a.apartmentId, 'data:export'));
  const exporting = useMutation({
    mutationFn: async () => {
      const fresh = await Promise.all(
        apartments.map(
          async (a) =>
            (
              await ledgerControllerExportJournal(
                { period },
                (await scope.enter(a.apartmentId)).request,
              )
            ).data,
        ),
      );
      if (
        !fresh.every(agrees) ||
        JSON.stringify(journals) !== JSON.stringify(fresh)
      )
        throw Error('经营数据有变，请刷新后核对');
      download(period, fresh, category);
    },
  });
  if (!scope.apartments.length) return <Notice message="暂无经营报表权限" />;
  return (
    <div className="stack">
      <FieldPair>
        <label>
          经营账期
          <input
            type="month"
            value={period}
            disabled={exporting.isPending}
            onChange={(e) => filter('period', e.target.value)}
          />
        </label>
        <div className="controlField">
          报表范围
          <FormChoice
            fieldTitle="报表范围"
            value={apt}
            disabled={exporting.isPending}
            onChange={(e) => filter('apt', e.target.value)}
          >
            <option value="">全部授权公寓</option>
            {scope.apartments.map((a) => (
              <option key={a.apartmentId} value={a.apartmentId}>
                {label(a.apartmentId, a.name)}
              </option>
            ))}
          </FormChoice>
        </div>
      </FieldPair>
      {apartments.map((member) => (
        <CashRecovery key={member.membershipId} member={member} />
      ))}
      {!!missing.length && (
        <Notice
          message={'无法完整对账，读取失败或复算不符：' + missing.join('、')}
          retry={refresh}
        />
      )}
      {!apartments.length && <Notice message="原公寓不可用，请重新选择" />}
      <section className="hero stack">
        <div className="line">
          <h2>
            {ready ? '月结核对一致' : '待核对'} · {totals.length}/
            {apartments.length} 栋
          </h2>
          <Button
            variant="link"
            disabled={!ready || !allowed || exporting.isPending}
            onClick={() => exporting.mutate()}
          >
            导出月报
          </Button>
        </div>
        {!allowed && <small>所选公寓未全部授权导出</small>}
        {exporting.error && (
          <Notice
            message="数据或权限可能已变化，未导出，请刷新核对"
            retry={refresh}
          />
        )}
        {ready && (
          <div className="facts">
            {Object.entries(metrics).map(([name, read]) => {
              const value = sum(totals, read);
              return (
                <div key={name}>
                  {name}
                  <strong>{value == null ? '缺失' : money(value)}</strong>
                </div>
              );
            })}
          </div>
        )}
        <small>
          到期按交租日，经营收付按上海实际发生月，退款与冲正记负数。押金单列期末余额，毛利按费用归属期计算。
        </small>
      </section>
      <CardGrid>
        {totals.map((t) => (
          <Card stack key={t.apartmentId}>
            <h3>{label(t.apartmentId, t.apartmentName)}</h3>
            <span>
              到期应收 {money(t.billProgress.receivable)} · 应付{' '}
              {money(t.billProgress.payable)}
            </span>
            <span>
              实收 {money(t.received)} · 实付 {money(t.paid)}
            </span>
            <span>
              空置 {t.vacancyDays ?? '—'} 房天 · 损失{' '}
              {t.vacancyCost == null ? '缺失' : money(t.vacancyCost)}
            </span>
            <Button
              variant="link"
              onClick={() => filter('apt', apt ? '' : t.apartmentId)}
            >
              {apt ? '返回组合' : '按栋查看'}
            </Button>
          </Card>
        ))}
      </CardGrid>
      <div className="controlField">
        经营明细
        <FormChoice
          fieldTitle="经营明细"
          value={category}
          disabled={exporting.isPending}
          onChange={(e) => filter('category', e.target.value)}
        >
          <option value="">全部明细</option>
          {Object.keys(columns).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </FormChoice>
      </div>
      <Card>
        {entries.slice((page - 1) * 20, page * 20).map((e, i) => (
          <div className="entry line" key={i}>
            <div>
              <strong>
                {e.category} · {money(e.amount)}
              </strong>
              <p>
                {e.day} · {e.name}{' '}
                {e.transactionId && ' · ' + e.transactionId.slice(-8)}
              </p>
            </div>
            {e.sourceId && (
              <Button variant="link" onClick={() => open(e)}>
                查看原单
              </Button>
            )}
          </div>
        ))}
      </Card>
      <Pager page={page} set={go} total={entries.length} />
      {entry && (
        <Drawer
          title={entry.name + ' · ' + entry.category}
          onClose={() => open(undefined)}
        >
          <strong>
            {entry.day} · {money(entry.amount)}
          </strong>
          <small>流水或单据 {entry.transactionId}</small>
          <Source entry={entry} />
        </Drawer>
      )}
    </div>
  );
}
