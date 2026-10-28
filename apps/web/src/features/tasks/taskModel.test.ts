import type {
  Bill,
  Checkout,
  Lease,
  MeterReadingTaskDto,
} from '@rental-hub/api-client';
import { buildRentalTasks } from './taskModel';

const now = new Date('2026-10-15T12:00:00');
const lease = {
  id: 'lease-1',
  status: 'ACTIVE',
  endDate: '2026-10-20',
  tenant: { name: '张三' },
  room: { roomNo: '201', apartment: { name: '寓序公寓' } },
} as Lease;
const bill = {
  id: 'bill-1',
  leaseId: lease.id,
  status: 'UNPAID',
  confirmedAmount: 1200,
  paidAmount: 0,
  dueDate: '2026-10-01',
  lease,
} as unknown as Bill;

describe('待办任务模型', () => {
  it('将逾期账单和即将到期租约转换为不同任务', () => {
    const tasks = buildRentalTasks({
      bills: [bill],
      leases: [lease],
      readings: [],
      checkouts: [],
      now,
    });

    expect(tasks).toHaveLength(2);
    expect(tasks[0]).toMatchObject({ kind: '收款', path: '/bills/bill-1' });
    expect(tasks[1]).toMatchObject({ kind: '续租', path: '/leases/lease-1' });
  });

  it('排除已结清账单和超过三十天的租约', () => {
    const tasks = buildRentalTasks({
      bills: [{ ...bill, paidAmount: 1200 }],
      leases: [{ ...lease, endDate: '2026-12-01' }],
      readings: [],
      checkouts: [],
      now,
    });

    expect(tasks).toEqual([]);
  });

  it('聚合抄表和待结算退租任务', () => {
    const reading = {
      taskId: 'reading-1',
      apartmentName: '寓序公寓',
      roomNo: '201',
      month: '2026-10',
    } as MeterReadingTaskDto;
    const checkout = {
      id: 'checkout-1',
      status: 'INSPECTED',
      lease,
    } as Checkout;

    const tasks = buildRentalTasks({
      bills: [],
      leases: [],
      readings: [reading],
      checkouts: [checkout],
      now,
    });

    expect(tasks.map((task) => task.kind)).toEqual(['退租', '抄表']);
  });
});
