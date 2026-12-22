import {
  bookingsControllerList,
  disbursementsControllerList,
  paymentsControllerList,
  type Booking,
  type Disbursement,
  type Payment,
  type PaymentRefund,
} from '@rental-hub/api-client';
import { useQueries } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import { methods, Notice } from '../../components/business';
import { Choice, Drawer, Empty, Info } from '../../components/ui';
import { allPages } from '../../lib/allPages';
import { money } from '../../lib/money';
import { Manual } from '../expenses/Manual';
import { Paid } from '../expenses/Paid';
import { BillFilter, type BillRange } from './BillFilter';
import { FlowList } from './FlowList';
import { FlowRow } from './FlowRow';
import { FlowTools } from './FlowTools';
import { PaymentActions } from './PaymentActions';

type Flow = {
  id: string;
  name: string;
  title: string;
  amount: number;
  date: string;
  paidAt: string;
  method: string;
  lease?: string;
  row: PaymentRefund | Payment | Disbursement | Booking;
};

const flowKey = (f: Flow) => f.id + f.row.id + Math.sign(f.amount);
const cashDay = (at: string) =>
  new Date(Date.parse(at) + 8 * 3600000).toISOString().slice(0, 10);

/** 按真实交易合并收款与付款，退款和冲正按资金方向归类。 */
export default function Receipts({ today }: { today: string }) {
  const { scope, can, label } = useScope();
  const [query, search] = useState('');
  const [kind, choose] = useState('全部收支');
  const [range, filter] = useState<BillRange>();
  const [editing, edit] = useState(false);
  const [selected, select] = useState<string>();
  const managers = scope.apartments.filter((a) =>
    can(a.apartmentId, 'expense:manage'),
  );
  const [expense, add] = useState('');
  const reads = useQueries({
    queries: scope.apartments.map(({ apartmentId: id, name }) => ({
      queryKey: [...scope.queryKey, id, 'cashFlows'],
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const request = { ...(await scope.enter(id)).request, signal };
        const payments = await allPages((page) =>
          paymentsControllerList({ page, pageSize: 100 }, request),
        );
        const expenses: Disbursement[] = can(id, 'expense:view')
          ? await allPages((page) =>
              disbursementsControllerList({ page, pageSize: 100 }, request),
            )
          : [];
        const bookings =
          can(id, 'lease:view') || can(id, 'lease:manage')
            ? await allPages((page) =>
                bookingsControllerList({ page, pageSize: 100 }, request),
              )
            : [];
        const flows: Flow[] = [...payments, ...expenses].map((row) => {
          const incoming = 'leaseId' in row;
          const amount = incoming ? row.amount : -row.amount;
          const title = incoming
            ? [row.lease?.room?.roomNo, amount >= 0 ? '收款' : '退款']
                .filter(Boolean)
                .join(' ')
            : row.expense?.expenseType || row.expense?.payee || '支出';
          return {
            row,
            paidAt: row.paidAt,
            method: methods[row.method],
            id,
            name: label(id, name),
            amount,
            title: title + ' · ' + methods[row.method],
            date: cashDay(row.paidAt),
          };
        });
        for (const payment of payments) {
          for (const row of payment.refunds) {
            const method = methods[row.method];
            flows.push({
              row,
              id,
              name: label(id, name),
              lease: payment.leaseId,
              paidAt: row.refundedAt,
              method,
              date: cashDay(row.refundedAt),
              amount: -row.amount,
              title: [
                payment.lease?.room?.roomNo,
                payment.lease?.tenant?.name,
                '退款',
                method,
              ]
                .filter(Boolean)
                .join(' · '),
            });
          }
        }
        for (const row of bookings) {
          if (!row.depositAmount || row.paymentId || !row.depositPaidAt)
            continue;
          const method = methods[row.depositMethod];
          for (const refund of [false, true]) {
            const paidAt = refund ? row.refundedAt : row.depositPaidAt;
            if (!paidAt) continue;
            flows.push({
              row,
              id,
              name: label(id, name),
              paidAt,
              method,
              date: cashDay(paidAt),
              amount: refund ? -row.depositAmount : row.depositAmount,
              title: [
                row.roomLabel,
                row.contactName,
                refund ? '退还预订定金' : '预订定金',
                method,
              ]
                .filter(Boolean)
                .join(' · '),
            });
          }
        }
        return flows;
      },
    })),
  });
  const rows = reads
    .flatMap((r) => r.data ?? [])
    .filter(
      (f) =>
        (f.title + f.name).includes(query.trim()) &&
        (kind === '全部收支' ||
          (kind === '收入' ? f.amount > 0 : f.amount < 0)) &&
        (!range ||
          (f.date >= range.from &&
            f.date <= range.to &&
            (range.kind === '全部' || range.kind === f.method))),
    )
    .sort((a, b) => Date.parse(b.paidAt) - Date.parse(a.paidAt));
  const detail = selected
    ? rows.find((f) => flowKey(f) === selected)
    : undefined;
  const failed = reads.find((r) => r.error);
  return (
    <>
      <FlowTools
        query={query}
        search={search}
        kind={kind}
        choose={choose}
        edit={() => edit(true)}
        filtered={!!range}
        add={managers.length ? () => add(managers[0].apartmentId) : undefined}
      />
      {failed && (
        <Notice
          error={failed.error}
          busy={failed.isFetching}
          retry={() => void failed.refetch()}
        />
      )}
      <FlowList>
        {rows.map((f) => (
          <FlowRow
            key={flowKey(f)}
            title={f.title}
            apartment={f.name}
            date={f.date}
            income={f.amount >= 0}
            amount={money(f.amount)}
            open={() => select(flowKey(f))}
          />
        ))}
        {!rows.length && (
          <Empty>
            {reads.some((r) => r.isPending) ? '正在加载…' : '暂无记录'}
          </Empty>
        )}
      </FlowList>
      {editing && (
        <BillFilter
          today={today}
          flow
          fees={[]}
          range={range}
          close={() => edit(false)}
          apply={(v) => {
            filter(v);
            edit(false);
          }}
        />
      )}
      {detail && (
        <Drawer title="流水详情" onClose={() => select(undefined)}>
          <section className="tw:bg-fin tw:text-inverse tw:rounded-card tw:p-card-pad">
            {detail.name} · {detail.date}
            <strong className="tw:block tw:text-page-title">
              {detail.amount > 0 ? '+' : ''}
              {money(detail.amount)}
            </strong>
            {detail.method}
          </section>
          <div>
            <Info label="摘要">{detail.title}</Info>
            {'expenseId' in detail.row ? (
              <Link
                to={
                  '/expenses?apt=' + detail.id + '&item=' + detail.row.expenseId
                }
              >
                关联办理记录 · 原应付 ›
              </Link>
            ) : 'depositAmount' in detail.row ? (
              <Link to="/recruit?view=bookings">关联办理记录 · 预订 ›</Link>
            ) : (
              can(detail.id, 'lease:view') && (
                <Link
                  to="/leases"
                  state={{
                    id:
                      'leaseId' in detail.row
                        ? detail.row.leaseId
                        : detail.lease,
                    apartmentId: detail.id,
                    history: true,
                  }}
                >
                  关联办理记录 ›
                </Link>
              )
            )}
          </div>
          {'depositAmount' in detail.row ? (
            <Info label="收付方式">{detail.method}</Info>
          ) : 'refundedAt' in detail.row ? (
            <Info label="原收款">{detail.row.paymentId}</Info>
          ) : 'leaseId' in detail.row ? (
            <PaymentActions id={detail.id} row={detail.row} />
          ) : (
            <Paid detail id={detail.id} row={detail.row} />
          )}
        </Drawer>
      )}
      {expense && (
        <Drawer title="登记支出" onClose={() => add('')}>
          <Choice
            label="选择公寓"
            value={expense}
            options={managers.map((a) => ({
              value: a.apartmentId,
              label: label(a.apartmentId, a.name),
            }))}
            onChange={add}
          />
          <Manual key={expense} id={expense} done={() => add('')} />
        </Drawer>
      )}
    </>
  );
}
