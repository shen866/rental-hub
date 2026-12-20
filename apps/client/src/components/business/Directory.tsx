import { useContext, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { Entry, type Panel } from '../../auth/entry';
import { Icon, type IconName } from '../ui/Icon';

type Item = readonly [string, IconName, Panel | `/${string}`];
const groups: readonly [string, string, readonly Item[]][] = [
  [
    '公寓管理',
    'apt',
    [
      ['公寓档案', 'Building', '/apartments'],
      ['公寓组合', 'Layers', 'groups'],
      ['拿房合同', 'Landlord', '/contracts'],
      ['新建公寓', 'NewBuilding', 'create'],
      ['加入公寓', 'Mail', 'join'],
      ['成员与岗位', 'Team', '/team'],
    ],
  ],
  [
    '房源与工单',
    'unit',
    [
      ['房间速览', 'Grid', '/rooms'],
      ['房源日历', 'Calendar', '/rooms?view=calendar'],
      ['房间管理', 'Manage', '/rooms?view=list'],
      ['新增房间', 'NewDoor', '/rooms?view=new'],
      ['维修工单', 'Wrench', '/orders'],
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
      ['房东档案', 'Phonebook', '/owners'],
    ],
  ],
  [
    '账单与抄表',
    'fin',
    [
      ['账单收款', 'Bill', '/bills'],
      ['抄表出账', 'Meter', '/meters'],
      ['费用类型', 'Tag', '/fees'],
    ],
  ],
  [
    '收支与经营',
    'dashboard',
    [
      ['经营月报', 'Histogram', '/ledger'],
      ['应付与支出', 'Outgo', '/expenses'],
    ],
  ],
];

/** 按业务模块分组，只暴露已有真实办理流程的操作。 */
export default function Directory({ onNavigate }: { onNavigate?: () => void }) {
  const open = useContext(Entry);
  return (
    <div className="directory">
      {groups.map(([title, tone, items]) => (
        <section
          key={tone}
          style={{ '--module-color': 'var(--' + tone + ')' } as CSSProperties}
        >
          <h3>{title}</h3>
          <div className="hub card">
            {items.map(([name, icon, target]) => {
              const body = (
                <>
                  <Icon name={icon} size={23} />
                  <span>{name}</span>
                </>
              );
              return target === 'create' ||
                target === 'join' ||
                target === 'groups' ? (
                <button
                  className="directoryItem"
                  key={name}
                  onClick={() => open(target)}
                >
                  {body}
                </button>
              ) : (
                <Link
                  key={name}
                  className="directoryItem"
                  to={target}
                  onClick={onNavigate}
                >
                  {body}
                </Link>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
