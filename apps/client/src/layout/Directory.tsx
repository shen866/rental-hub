import { clsx } from 'clsx';
import { useContext, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { Entry, type Panel } from '../auth/entry';
import { surfaceClasses } from '../components/ui/styles';
import { Button, Icon, type IconName } from '../components/ui';
import styles from './Directory.module.css';

type Item = readonly [string, IconName, (Panel | `/${string}`)?];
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
/** 按业务模块分组，只暴露已有真实办理流程的操作。 */
export default function Directory({ onNavigate }: { onNavigate?: () => void }) {
  const open = useContext(Entry);
  return (
    <div className="tw:grid tw:gap-md">
      {groups.map(([title, tone, items]) => (
        <section
          key={tone}
          style={{ '--module-color': 'var(--' + tone + ')' } as CSSProperties}
        >
          <h3
            className={clsx(
              styles.heading,
              'tw:py-1.5 tw:mt-0 tw:mr-0 tw:mb-1.25 tw:ml-xs',
              'tw:text-body-size',
            )}
          >
            {title}
          </h3>
          <div
            className={clsx(
              surfaceClasses,
              'tw:grid tw:grid-cols-4 tw:gap-0.5',
              'tw:p-xs',
              'tw:max-handset:py-0.75 tw:max-handset:px-0 tw:max-handset:gap-0',
            )}
          >
            {items.map(([name, icon, target]) => {
              const body = (
                <>
                  <Icon
                    className={clsx(
                      'tw:block',
                      'tw:w-5.75 tw:h-5.75',
                      'tw:[color:light-dark(var(--module-color),color-mix(in_srgb,var(--module-color),white_52%))]',
                    )}
                    name={icon}
                    size={23}
                  />
                  <span className="tw:text-text">{name}</span>
                </>
              );
              const handleSelect =
                target === 'create' || target === 'join' || target === 'groups'
                  ? () => open(target)
                  : undefined;
              return handleSelect ? (
                <Button
                  appearance="plain"
                  className={directoryItemClasses}
                  key={name}
                  onClick={handleSelect}
                >
                  {body}
                </Button>
              ) : (
                <Link
                  key={name}
                  className={directoryItemClasses}
                  to={target ?? '/'}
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
const directoryItemClasses = clsx(
  'tw:flex tw:flex-col tw:items-center tw:justify-center tw:gap-xs',
  'tw:py-1.25 tw:px-0 tw:min-h-15 tw:min-w-0',
  'tw:rounded-xl',
  'tw:text-caption tw:font-medium tw:text-accent',
  'tw:active:bg-selected',
  'tw:max-handset:text-micro',
  'tw:hover:bg-selected tw:hover:opacity-100',
);
