import type {
  Bill,
  Checkout,
  Lease,
  MeterReadingTaskDto,
} from '@rental-hub/api-client';
import { outstanding } from '../../data/RentalDataContext';
import { date, money } from '../../lib/format';

export const taskFilters = ['全部', '收款', '抄表', '退租', '续租'] as const;
export type TaskFilter = (typeof taskFilters)[number];

type TaskKind = Exclude<TaskFilter, '全部'>;

export type RentalTask = {
  id: string;
  kind: TaskKind;
  title: string;
  description: string;
  path: string;
  priority: number;
};

type TaskSource = {
  bills: Bill[];
  leases: Lease[];
  readings: MeterReadingTaskDto[];
  checkouts: Checkout[];
  now?: Date;
};

const DAY_IN_MS = 86400000;

function daysUntil(value: string, now: Date) {
  return Math.ceil((new Date(value).getTime() - now.getTime()) / DAY_IN_MS);
}

function billTask(bill: Bill, now: Date): RentalTask | null {
  const remaining = outstanding(bill);
  if (
    remaining <= 0 ||
    !['UNPAID', 'UNVERIFIED', 'REFUND_PENDING'].includes(bill.status)
  )
    return null;
  const overdue = bill.dueDate && daysUntil(bill.dueDate, now) < 0;
  return {
    id: `bill-${bill.id}`,
    kind: '收款',
    title: `${bill.lease.tenant.name} · ${bill.lease.room.roomNo}`,
    description: `${overdue ? '已逾期' : `${date(bill.dueDate)} 到期`} · 待收 ${money(remaining)}`,
    path: `/bills/${bill.id}`,
    priority: overdue ? 0 : 4,
  };
}

function renewalTask(lease: Lease, now: Date): RentalTask | null {
  if (lease.status !== 'ACTIVE' || !lease.endDate) return null;
  const days = daysUntil(lease.endDate, now);
  if (days < 0 || days > 30) return null;
  return {
    id: `lease-${lease.id}`,
    kind: '续租',
    title: `${lease.tenant.name} · ${lease.room.roomNo}`,
    description: `${days === 0 ? '今天' : `${days} 天后`}租约到期 · 请及时联系租客`,
    path: `/leases/${lease.id}`,
    priority: 3,
  };
}

/** 将各业务模块的待处理记录转换为统一的任务队列。 */
export function buildRentalTasks({
  bills,
  leases,
  readings,
  checkouts,
  now = new Date(),
}: TaskSource): RentalTask[] {
  const billTasks = bills
    .map((bill) => billTask(bill, now))
    .filter((task) => task !== null);
  const renewalTasks = leases
    .map((lease) => renewalTask(lease, now))
    .filter((task) => task !== null);
  const readingTasks: RentalTask[] = readings.map((task) => ({
    id: `reading-${task.taskId}`,
    kind: '抄表',
    title: `${task.apartmentName} · ${task.roomNo}`,
    description: `${task.month} 水电读数待录入`,
    path: '/meter-readings',
    priority: 2,
  }));
  const checkoutTasks: RentalTask[] = checkouts
    .filter((checkout) => checkout.status === 'INSPECTED' && checkout.lease)
    .map((checkout) => ({
      id: `checkout-${checkout.id}`,
      kind: '退租',
      title: `${checkout.lease.tenant.name} · ${checkout.lease.room.roomNo}`,
      description: '退租验收已完成 · 待结算',
      path: '/checkouts',
      priority: 1,
    }));
  return [
    ...billTasks,
    ...checkoutTasks,
    ...readingTasks,
    ...renewalTasks,
  ].sort(
    (left, right) =>
      left.priority - right.priority || left.title.localeCompare(right.title),
  );
}
