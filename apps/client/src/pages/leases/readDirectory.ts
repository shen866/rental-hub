import { type LeasePanel } from './leasePanels';
import {
  paymentsControllerList,
  bookingsControllerList,
  checkoutsControllerList,
  depositsControllerList,
  landlordDepositsControllerList,
  landlordsControllerList,
  leasesControllerList,
  visitsControllerList,
} from '@rental-hub/api-client';
import { allPages } from '../../lib/allPages';
import { money } from '../../lib/money';
import type { DirectoryKey } from './LeaseDirectory';
type Entry = {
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
        title: o.name,
        detail: ['房东', apartment, o.phone].filter(Boolean).join(' · '),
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
          ...(checkout ? { activity: 'CHECKOUT_PLANNED' } : {}),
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
      if (checkout && l.checkoutPlan)
        entries.push({
          title: room,
          detail: tenant,
          date: l.checkoutPlan.terminateDate,
          lease,
          floor: l.room?.floor ?? undefined,
          panel:
            l.canSettle &&
            can(id, 'lease:manage') &&
            l.checkoutPlan.terminateDate <= today
              ? 'checkout'
              : undefined,
        });
      if (people && !seen.has(l.tenantId)) {
        seen.add(l.tenantId);
        entries.push({
          title: tenant,
          detail: ['租客', apartment, room, l.tenant?.phone]
            .filter(Boolean)
            .join(' · '),
          lease,
          date: '',
          panel: 'tenant',
          group: '租客',
        });
      }
      if (archive) {
        for (const event of l.history ?? [])
          entries.push({ ...event, detail, lease, panel: 'history' });
        if (l.checkoutPlan)
          entries.push({
            title: 'schedule',
            detail,
            date: l.checkoutPlan.terminateDate,
            lease,
          });
        if (l.plannedTransferDate)
          entries.push({
            title: '预约换房',
            detail,
            date: l.plannedTransferDate,
            lease,
          });
      }
    }
  }

  return entries;
}
/** 只从具备对应查看权限的公寓加载招租和收付款。 */
async function readActivity({ request, apartment, id, can }: Source) {
  const entries: Entry[] = [];

  const visits = await allPages((page, pageSize) =>
    visitsControllerList({ page, pageSize }, request),
  );
  for (const v of visits)
    entries.push({
      title: v.closedAt ? '已结束带看' : '安排带看',
      detail: [apartment, v.roomNo, v.contactName, v.note]
        .filter(Boolean)
        .join(' · '),
      date: v.closedAt ?? v.startsAt,
      path: '/recruit?view=visits',
    });
  const bookings = await allPages((page, pageSize) =>
    bookingsControllerList({ page, pageSize }, request),
  );
  if (can(id, 'bill:view')) {
    const payments = await allPages((page, pageSize) =>
      paymentsControllerList({ page, pageSize }, request),
    );
    for (const pay of payments)
      entries.push({
        title: pay.reversalOfId ? '冲正' : pay.amount < 0 ? '退款' : '收款',
        detail: [
          apartment,
          pay.lease?.room?.roomNo,
          pay.lease?.tenant?.name,
          pay.note,
        ]
          .filter(Boolean)
          .join(' · '),
        date: pay.paidAt,
        tail: money(pay.amount),
        path: '/bills?view=flows&apt=' + id,
      });
  }
  for (const b of bookings) {
    if (b.refundedAt)
      entries.push({
        title: '退还定金',
        detail: [apartment, b.roomLabel, b.contactName]
          .filter(Boolean)
          .join(' · '),
        date: b.refundedAt,
        tail: money(b.depositAmount ?? 0),
        path: '/bills?view=flows&apt=' + id,
      });
    entries.push({
      title: '预订',
      detail: [apartment, b.roomLabel, b.contactName]
        .filter(Boolean)
        .join(' · '),
      date: b.createdAt,
      path: '/recruit?view=bookings',
      tail: money(b.depositAmount ?? 0),
    });
  }

  return entries;
}
/** 交接双方与净额来自结算快照，作废记录保留原金额。 */
async function readHandovers({ request, apartment, id }: Source) {
  const entries: Entry[] = [];
  const contracts = '/contracts?apt=' + id;

  const list = await allPages((page, pageSize) =>
    checkoutsControllerList({ page, pageSize }, request),
  );
  for (const c of list) {
    const s = c.settlement;
    entries.push({
      checkoutId: c.id,
      title:
        (c.leaseId ? '租客' : '房东') +
        '交接' +
        (s?.voidedAt ? ' · 已作废' : s ? ' · 已结算' : ' · 未结算'),
      date: c.createdAt,
      detail: [
        apartment,
        c.lease?.room?.roomNo,
        c.lease?.tenant?.name,
        c.masterLease?.landlord?.name,
        c.terminateDate?.slice(0, 10),
        c.inspectionNote,
      ]
        .filter(Boolean)
        .join(' · '),
      tail: s ? money(s.settlementNetAmount) : undefined,
      lease: c.leaseId ?? undefined,
      panel: 'history',
      path: c.masterLeaseId
        ? contracts + '&item=' + c.masterLeaseId
        : contracts,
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
        for (const t of d.transactions ?? [])
          entries.push({
            ...link,
            title:
              (d.type === 'ROOM' ? '房租押金' : '钥匙押金') +
              { CHARGE: '收取', REFUND: '退还', DEDUCT: '抵扣' }[t.type],
            date: t.createdAt,
            tail: money(t.amount),
          });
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
            path: contracts,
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
  return entries.map((e) => ({
    ...e,
    id,
    apartment,
    date:
      e.date.length > 10
        ? new Date(Date.parse(e.date) + 8 * 3600000).toISOString().slice(0, 19)
        : e.date,
  }));
}
