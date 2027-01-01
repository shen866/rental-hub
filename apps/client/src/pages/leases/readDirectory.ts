import { depositEntry } from './depositEntry';
import { visitSummary } from './viewing';
import { bookingSubject, canStartCheckout } from './directoryRules';
import type {
  Booking,
  VisitDto,
  PaymentListItemDto,
  PaymentRefund,
  CheckoutDetailDto,
  DepositTransaction,
  LandlordDepositTransaction,
} from '@rental-hub/api-client';
import { type LeasePanel } from './leasePanels';
import {
  paymentsControllerList,
  bookingsControllerList,
  checkoutsControllerList,
  depositsControllerList,
  landlordDepositsControllerList,
  landlordsControllerList,
  leasesControllerList,
} from '@rental-hub/api-client';
import { allPages } from '../../lib/allPages';
import { money } from '../../lib/money';
import type { DirectoryKey } from './LeaseDirectory';
export type Original =
  | { kind: 'payment'; row: PaymentListItemDto }
  | { kind: 'refund'; row: PaymentRefund; payment: PaymentListItemDto }
  | { kind: 'booking'; row: Booking }
  | { kind: 'visit'; row: VisitDto }
  | { kind: 'checkout'; row: CheckoutDetailDto }
  | { kind: 'deposit'; row: DepositTransaction | LandlordDepositTransaction };
type Entry = {
  original?: Original;
  ref?: string;
  checkoutId?: string;
  title: string;
  detail: string;
  date: string;
  tail?: string;
  lease?: string;
  panel?: LeasePanel;
  path?: string;
  floor?: number;
  group?: string;
};

type Source = {
  request: RequestInit;
  id: string;
  apartment: string;
  view: DirectoryKey;
  direct: boolean;
  name: string;
  today: string;
  can: (id: string, permission: string) => boolean;
};
/** 联系人按公寓和租客去重，计划退房按租约所属楼层定位。 */
async function readContracts({
  request,
  apartment,
  id,
  can,
  view,
  today,
  direct,
}: Source) {
  const entries: Entry[] = [];
  const checkout = view === 'CHECKOUT',
    people = view === 'people',
    archive = view === 'archive';
  if (people && can(id, 'landlord:view')) {
    const owners = await allPages((page, pageSize) =>
      landlordsControllerList({ page, pageSize }, request),
    );
    for (const o of owners)
      entries.push({
        title: o.name ?? '未登记姓名',
        detail: o.phone || '未登记电话',
        date: '',
        path: '/owners?apt=' + id + '&owner=' + o.id,
        group: '房东',
      });
  }
  if ((people || checkout || archive) && can(id, 'lease:view')) {
    const leases = await allPages((page, pageSize) =>
      leasesControllerList(
        {
          page,
          pageSize,
          includeHistory: archive ? 'true' : undefined,
          activity: checkout
            ? direct
              ? 'OCCUPIED'
              : 'CHECKOUT_PLANNED'
            : undefined,
        },
        request,
      ),
    );
    const seen = new Set<string>();
    for (const l of leases) {
      const lease = l.id;
      const tenant = l.tenant?.name ?? '未登记';
      const room = l.room?.roomNo ?? l.ref;
      const detail = [apartment, room, tenant].join(' · ');
      if (checkout) {
        const planned = l.checkoutPlan?.terminateDate;
        const eligible = canStartCheckout(l, today, can(id, 'lease:manage'));
        if (direct ? !!planned || !eligible : !planned) continue;
        entries.push({
          title: room,
          detail: tenant,
          ref: l.ref,
          date: planned ?? '',
          lease,
          floor: l.room?.floor ?? undefined,
          panel:
            eligible && (!planned || planned <= today) ? 'checkout' : undefined,
        });
      }
      if (people && !seen.has(l.tenantId)) {
        seen.add(l.tenantId);
        entries.push({
          title: [room, tenant].join(' · '),
          floor: l.room?.floor ?? undefined,
          detail: l.tenant?.phone || '未登记电话',
          lease,
          date: '',
          panel: 'tenant',
          group: '租客',
        });
      }
      if (archive) {
        for (const event of l.history ?? [])
          entries.push({
            ...event,
            detail,
            lease,
            ref: l.ref,
            panel: 'history',
          });
        if (l.checkoutPlan)
          entries.push({
            title: '预约退房',
            ref: l.ref,
            detail,
            date: l.checkoutPlan.terminateDate,
            panel: 'history',
            lease,
          });
        if (l.plannedTransferDate)
          entries.push({
            title: '预约换房',
            ref: l.ref,
            detail,
            date: l.plannedTransferDate,
            panel: 'history',
            lease,
          });
      }
    }
  }

  return entries;
}
/** 只从具备对应查看权限的公寓加载招租和收付款。 */
async function readActivity({ request, apartment, name, id, can }: Source) {
  const entries: Entry[] = [];

  const bookings = await allPages((page, pageSize) =>
    bookingsControllerList({ page, pageSize }, request),
  );
  if (can(id, 'bill:view')) {
    const payments = await allPages((page, pageSize) =>
      paymentsControllerList({ page, pageSize }, request),
    );
    for (const pay of payments) {
      const detail = [
        apartment,
        pay.lease?.room?.roomNo,
        pay.lease?.tenant?.name,
      ]
        .filter(Boolean)
        .join(' · ');
      entries.push({
        title: pay.reversalOfId ? '冲正' : pay.amount < 0 ? '退款' : '收款',
        detail,
        date: pay.paidAt,
        tail: money(pay.amount),
        original: { kind: 'payment', row: pay },
      });
      for (const refund of pay.refunds)
        entries.push({
          title: '退款',
          detail,
          date: refund.refundedAt,
          tail: money(-refund.amount),
          original: { kind: 'refund', row: refund, payment: pay },
        });
    }
  }
  for (const b of bookings) {
    const original = { kind: 'booking', row: b } as const;
    const detail = bookingSubject(apartment, name, b.roomLabel, b.contactName);
    const tail = b.depositAmount == null ? '无定金' : money(b.depositAmount);
    if (b.refundedAt)
      entries.push({
        title: '退还定金',
        detail,
        date: b.refundedAt,
        tail,
        original,
      });
    entries.push({ title: '预订', detail, date: b.createdAt, tail, original });
  }
  return entries;
}
/** 交接双方与净额来自结算快照，作废记录保留原金额。 */
async function readHandovers({ request, apartment }: Source) {
  const entries: Entry[] = [];
  const list = await allPages((page, pageSize) =>
    checkoutsControllerList({ page, pageSize }, request),
  );
  for (const c of list) {
    const s = c.settlement;
    entries.push({
      checkoutId: c.id,
      title:
        (c.isTransferOut
          ? '换房转出结算'
          : c.leaseId
            ? '退房结算'
            : '房东交接') +
        (s?.voidedAt ? ' · 已作废' : s ? ' · 已结算' : ' · 未结算'),
      date: c.createdAt,
      detail: [
        apartment,
        c.lease?.room?.roomNo,
        c.lease?.ref,
        c.lease?.tenant?.name,
        c.masterLease?.landlord?.name,
        c.terminateDate?.slice(0, 10),
        c.inspectionNote,
      ]
        .filter(Boolean)
        .join(' · '),
      tail: s ? money(s.settlementNetAmount) : undefined,
      original: { kind: 'checkout', row: c },
    });
  }

  return entries;
}
/** 房东与租客分账，按交易时间展示收退和抵扣。 */
async function readDeposits({ request, apartment, id, can, view }: Source) {
  const entries: Entry[] = [];
  const extra = view === 'extraBonds';
  const contracts = '/contracts?apt=' + id;
  if (can(id, 'deposit:view')) {
    const list = await allPages((page, pageSize) =>
      depositsControllerList(
        { page, pageSize, ...(extra ? { heldKeys: 'true' } : {}) },
        request,
      ),
    );
    for (const d of list) {
      const detail = [apartment, d.lease?.room?.roomNo, d.lease?.tenant?.name]
        .filter(Boolean)
        .join(' · ');
      const link = { lease: d.leaseId, panel: 'deposit', detail } as const;
      if (extra)
        entries.push({
          ...link,
          title: '持有钥匙押金',
          date: d.createdAt,
          tail: money(d.paidAmount - d.refundedAmount - d.deductedAmount),
        });
      else
        for (const t of d.transactions ?? []) {
          const entry = depositEntry(t);
          entries.push({
            detail,
            original: { kind: 'deposit', row: t },
            title: (d.type === 'ROOM' ? '房租押金' : '钥匙押金') + entry.action,
            date: t.createdAt,
            tail: money(entry.amount),
          });
        }
    }
  }
  if (can(id, 'master_lease:view')) {
    const list = await allPages((page, pageSize) =>
      landlordDepositsControllerList({ page, pageSize }, request),
    );
    for (const d of list) {
      const detail = [apartment, d.masterLease?.landlord?.name]
        .filter(Boolean)
        .join(' · ');
      if (extra)
        entries.push({
          title: detail,
          detail:
            '已付 ' +
            money(d.paidAmount) +
            ' · 收回 ' +
            money(d.refundedAmount) +
            ' · 抵扣 ' +
            money(d.deductedAmount),
          tail: money(d.paidAmount - d.refundedAmount - d.deductedAmount),
          date: d.createdAt,
          path: can(id, 'expense:view')
            ? '/expenses?apt=' + id + '&contract=' + d.masterLeaseId
            : contracts,
          group: '付房东押金',
        });
      else
        for (const t of d.transactions ?? [])
          entries.push({
            title:
              '房东押金' +
              { PAY: '支付', DEDUCT: '抵扣', RECOVER: '收回' }[t.type],
            detail,
            date: t.paidAt,
            tail: money(t.amount),
            original: { kind: 'deposit', row: t },
          });
    }
  }

  return entries;
}
/** 单公寓内顺序读取各来源，业务时间统一为上海本地时间。 */
export async function readDirectory(source: Source) {
  const { id, apartment, view } = source;
  const entries: Entry[] = [];
  if (view === 'people' || view === 'CHECKOUT' || view === 'archive')
    entries.push(...(await readContracts(source)));
  if (view === 'archive') entries.push(...(await readActivity(source)));
  if (view === 'archive' || view === 'handoverLog')
    entries.push(...(await readHandovers(source)));
  if (view === 'archive' || view === 'extraBonds' || view === 'bondLog')
    entries.push(...(await readDeposits(source)));
  return directoryRows(entries, id, apartment);
}
export function visitRecords(visits: VisitDto[]) {
  return directoryRows(
    visits.map((v) => ({
      title: v.closedAt ? '已结束带看' : '预约带看',
      detail: [v.contactName, visitSummary(v)].join(' · '),
      date: v.closedAt ?? v.startsAt,
      original: { kind: 'visit', row: v },
    })),
    '',
    '',
  );
}
function directoryRows(entries: Entry[], id: string, apartment: string) {
  return entries.map((e) => ({
    ...e,
    instant: e.date,
    id,
    apartment,
    date:
      e.date.length > 10
        ? new Date(Date.parse(e.date) + 8 * 3600000).toISOString().slice(0, 19)
        : e.date,
  }));
}
