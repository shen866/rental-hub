import { visitsEnabled } from '../features';
import type { Panel } from '../auth/entry';
import type { IconName } from '@rental-hub/ui';

type Item = readonly [
  string,
  IconName,
  Extract<Panel, 'team' | 'scope'> | `/${string}`,
  aliases?: readonly string[],
];
export const groups: readonly [string, string, readonly Item[]][] = [
  [
    '招租',
    'prospect',
    [
      ['可出租房源', 'Recruit', '/rooms?filter=available', ['出租', '空房']],
      ['新增预订', 'Book', '/recruit?view=reserve', ['预定', '订房']],
      ['直接签约', 'Sign', '/recruit?view=sign'],
      ['已预订房间', 'Calendar', '/rooms?filter=reserved', ['已预定']],
      ...(visitsEnabled
        ? [
            [
              '预约带看',
              'Visit',
              '/recruit?view=visit',
              ['看房', '租房意向', '安排带看'],
            ] as const,
            [
              '带看安排',
              'Visit',
              '/recruit?view=visits',
              ['客户意向', '匹配房间'],
            ] as const,
          ]
        : []),
    ],
  ],
  [
    '账单与抄表',
    'fin',
    [
      ['账单收款', 'Bill', '/bills', ['收租', '收款登记']],
      ['水电抄表', 'Meter', '/all?view=read'],
      ['临时收费', 'Charge', '/bills?view=charge', ['加收']],
      ['费用类型', 'Tag', '/fees'],
    ],
  ],
  [
    '房源与工单',
    'unit',
    [
      ['房间速览', 'Grid', '/rooms'],
      ['房源日历', 'Calendar', '/rooms?view=calendar'],
      ['维修工单', 'Wrench', '/orders', ['报修']],
      ['房间管理', 'Manage', '/rooms?view=manage'],
      ['新增房间', 'NewDoor', '/rooms?view=new'],
    ],
  ],
  [
    '租约服务',
    'lease',
    [
      ['租约', 'File', '/leases'],
      [
        '通讯录',
        'Phonebook',
        '/leases?view=people',
        ['联系人', '租客与房东', '租户', '电话'],
      ],
      ['退房结算', 'Receipt', '/leases?view=CHECKOUT', ['退租']],
      ['押金台账', 'Bankcard', '/leases?view=DEPOSITS'],
      ['办理记录', 'History', '/leases?view=archive'],
      ['交接结算单', 'Receipt', '/leases?view=handoverLog'],
    ],
  ],
  [
    '收支与经营',
    'dashboard',
    [
      ['收支流水', 'Flow', '/bills?view=flows', ['收付款记录']],
      ['登记支出', 'Outgo', '/expenses?item=new'],
      ['应付与支出', 'Outgo', '/expenses'],
      ['经营月报', 'Histogram', '/ledger'],
    ],
  ],
  [
    '公寓管理',
    'apt',
    [
      ['公寓档案', 'Manage', '/apartments', ['公寓管理', '新建公寓']],
      ['公寓组合', 'Layers', 'scope', ['经营范围', '管理组合']],
      ['拿房合同', 'Landlord', '/contracts', ['房东合同']],
      ['房东档案', 'Landlord', '/owners', ['业主']],
      ['成员与岗位', 'Team', 'team', ['员工', '权限']],
      [
        '高级设置',
        'Manage',
        '/preferences',
        ['出账设置', '抄表提醒', '工单设置'],
      ],
      ['数据导入导出', 'Upload', '/imports', ['数据迁移', '迁出', 'Excel']],
    ],
  ],
];

export const viewTitles = new Map<string, string>(
  groups.flatMap(([, , items]) =>
    items.flatMap(([name, , target]) =>
      target.includes('?view=') ? [[target, name] as const] : [],
    ),
  ),
);

/** 搜索沿用按日常经营预期使用频率排好的分组和入口顺序。 */
export function directorySections(keyword: string) {
  const query = keyword.trim().toLowerCase();
  return groups
    .map(([title, tone, items]) => ({
      title,
      tone,
      items: title.includes(query)
        ? items
        : items.filter(
            ([name, , , aliases]) =>
              name.includes(query) ||
              aliases?.some((alias) => alias.toLowerCase().includes(query)),
          ),
    }))
    .filter((section) => section.items.length > 0);
}
