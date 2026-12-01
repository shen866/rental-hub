import { hasPermission } from './permissions';

type User = Parameters<typeof hasPermission>[0];
type Destination = {
  path: string;
  label: string;
  // 满足任意一组权限即可进入，同组内的权限需同时具备。
  access: string[][];
};

const financeRead = [['bill:view'], ['expense:view']];
const leaseRecords = [['lease:view'], ['lease:manage']];
export const workOrderCreate = [
  'work_order:manage',
  'room:view',
  'apartment:view',
];

const destinations: Record<'property' | 'rental' | 'finance', Destination[]> = {
  property: [
    {
      path: '/apartments',
      label: '公寓',
      access: [['apartment:view'], ['apartment:manage']],
    },
    {
      path: '/master-leases',
      label: '拿房合同',
      access: [['master_lease:view']],
    },
    {
      path: '/landlords',
      label: '房东档案',
      access: [['landlord:view'], ['landlord:manage']],
    },
  ],
  rental: [
    {
      path: '/leases',
      label: '租约',
      access: [['lease:view'], ['lease:manage', 'room:view']],
    },
    {
      path: '/checkouts',
      label: '退房结算',
      access: [['lease:view'], ['master_lease:view']],
    },
    { path: '/bookings', label: '预订', access: leaseRecords },
    { path: '/tenants', label: '租客', access: leaseRecords },
    { path: '/meter-readings', label: '抄表', access: financeRead },
    {
      path: '/work-orders',
      label: '工单',
      access: [['work_order:view'], workOrderCreate],
    },
  ],
  finance: [
    { path: '/bills', label: '应收账单', access: [['bill:view']] },
    {
      path: '/expenses',
      label: '应付支出',
      access: [['expense:view'], ['expense:manage', 'apartment:view']],
    },
    {
      path: '/deposits',
      label: '押金台账',
      access: [['deposit:view'], ['master_lease:view']],
    },
    { path: '/payments', label: '收支流水', access: financeRead },
  ],
};

export type BusinessModule = keyof typeof destinations;
export const moduleLabels = {
  property: '房源',
  rental: '租务',
  finance: '账务',
};

export function availablePages(module: BusinessModule, user: User) {
  return destinations[module].filter(({ access }) =>
    access.some((group) =>
      group.every((permission) => hasPermission(user, permission)),
    ),
  );
}
