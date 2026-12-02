import { hasPermission } from './permissions';

type User = Parameters<typeof hasPermission>[0];
type Destination = {
  path: string;
  label: string;
  // 满足任意一组权限即可进入，同组内的权限需同时具备。
  access: string[][];
};

const leaseRecords = [['lease:view'], ['lease:manage']];
export const workOrderCreate = [
  'work_order:manage',
  'room:view',
  'apartment:view',
];

const destinations: Record<'property' | 'rental', Destination[]> = {
  property: [
    {
      path: '/apartments',
      label: '公寓',
      access: [['apartment:view'], ['apartment:manage']],
    },
  ],
  rental: [
    {
      path: '/leases',
      label: '租约',
      access: leaseRecords,
    },
  ],
};

export type BusinessModule = keyof typeof destinations;
export const moduleLabels = {
  dashboard: '工作台',
  profile: '我的',
  property: '房源',
  rental: '租约',
};

export function availablePages(module: BusinessModule, user: User) {
  return destinations[module].filter(({ access }) =>
    access.some((group) =>
      group.every((permission) => hasPermission(user, permission)),
    ),
  );
}
