import type { Panel } from '../auth/entry';
import type { IconName } from '../components/ui';

type Item = readonly [string, IconName, (Panel | `/${string}`)?];
export const groups: readonly [string, string, readonly Item[]][] = [
  [
    '公寓与合同',
    'apt',
    [
      ['公寓管理', 'Building', '/apartments'],
      ['公寓组合', 'Layers', '/apartment-groups'],
      ['拿房合同', 'Landlord', '/contracts'],
      ['新建公寓', 'NewBuilding', 'create'],
      ['加入公寓', 'Mail', 'join'],
      ['成员与岗位', 'Team', 'team'],
    ],
  ],
  [
    '房源与工单',
    'unit',
    [
      ['房间速览', 'Grid', '/rooms'],
      ['房源日历', 'Calendar', '/rooms?view=calendar'],
      ['房间管理', 'Manage', '/rooms?view=manage'],
      ['新增房间', 'NewDoor', '/rooms?view=new'],
      ['维修工单', 'Wrench', '/orders'],
      ['数据迁移', 'Upload', '/imports'],
    ],
  ],
  [
    '招租',
    'prospect',
    [
      ['招租', 'Recruit', '/recruit'],
      ['安排带看', 'Visit', '/recruit?view=visit'],
      ['新增预订', 'Book', '/recruit?view=reserve'],
      ['直接签约', 'Sign', '/recruit?view=sign'],
    ],
  ],
  [
    '租约服务',
    'lease',
    [
      ['租约', 'File', '/leases'],
      ['退房结算', 'Receipt', '/leases?view=CHECKOUT'],
      ['押金台账', 'Bankcard', '/leases?view=DEPOSITS'],
      ['租客与房东', 'Phonebook', '/leases?view=people'],
      ['办理记录', 'History', '/leases?view=archive'],
      ['交接结算单', 'Receipt', '/leases?view=handoverLog'],
      ['房东档案', 'Landlord', '/owners'],
    ],
  ],
  [
    '账单与抄表',
    'fin',
    [
      ['账单收款', 'Bill', '/bills'],
      ['出账异常', 'ExclamationCircle', '/meters?view=failures'],
      ['抄表出账', 'Meter', '/meters'],
      ['抄表记录', 'Meter', '/meters?view=history'],
      ['临时收费', 'Charge', '/bills?view=charge'],
      ['费用类型', 'Tag', '/fees'],
    ],
  ],
  [
    '收支与经营',
    'dashboard',
    [
      ['收支流水', 'Flow', '/bills?view=flows'],
      ['经营月报', 'Histogram', '/ledger'],
      ['应付与支出', 'Outgo', '/expenses'],
      ['登记支出', 'Outgo', '/expenses?item=new'],
    ],
  ],
];

export const viewTitles = new Map<string, string>(
  groups.flatMap(([, , items]) =>
    items.flatMap(([name, , target]) =>
      target && target.includes('?view=') ? [[target, name] as const] : [],
    ),
  ),
);
