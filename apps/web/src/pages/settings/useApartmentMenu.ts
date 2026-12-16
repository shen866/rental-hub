import {
  BillOutline,
  UnorderedListOutline,
  PayCircleOutline,
  FileOutline,
  TeamOutline,
  SetOutline,
  UploadOutline,
  UserOutline,
  CalendarOutline,
  HistogramOutline,
  KeyOutline,
  LocationOutline,
} from 'antd-mobile-icons';
import { useAuth } from '../../auth/AuthContext';
import usePeopleAccess from '../people/usePeopleAccess';
import { hasPermission } from '../../lib/permissions';

/** 工作台、功能面板和桌面侧栏共用同一组本寓首页入口。 */
export function useApartmentPages(surface: 'dashboard' | 'navigation') {
  const { user, apartment } = useAuth();

  const base = '/apartments/' + apartment?.apartmentId;
  return [
    {
      title: '房间',
      path: '/apartments',
      icon: UnorderedListOutline,
      visible: hasPermission(user, 'room:view'),
    },
    {
      title: '租约',
      path: '/leases',
      icon: FileOutline,
      visible:
        hasPermission(user, 'lease:view') ||
        hasPermission(user, 'lease:manage'),
    },
    {
      title: '账单',
      path: '/bills',
      icon: BillOutline,
      visible: hasPermission(user, 'bill:view'),
    },
    {
      title: '公寓档案',
      path: base,
      icon: LocationOutline,
      visible: surface === 'dashboard' && hasPermission(user, 'apartment:view'),
    },
  ].filter((item) => item.visible);
}

/** 经营事项、核账和公寓管理分别按当前成员权限展示，零待办时仍能找到历史记录。 */
export default function useApartmentMenu(compact: boolean) {
  const { user, apartment } = useAuth();

  const id = apartment?.apartmentId;
  const base = '/apartments/' + id;
  const can = (...codes: string[]) =>
    codes.some((code) => hasPermission(user, code));
  const {
    title: peopleTitle,
    canViewTenants,
    canViewLandlords,
  } = usePeopleAccess();
  if (!apartment) return [];
  const groups = [
    {
      title: '日常经营',
      items: [
        {
          path: '/bookings',
          label: '预订',
          icon: CalendarOutline,
          visible: can('lease:view', 'lease:manage'),
        },
        {
          path: '/checkouts',
          label: '退房结算',
          icon: KeyOutline,
          visible: can('lease:view', 'master_lease:view'),
        },
        {
          path: '/meter-readings',
          label: '水电抄表',
          icon: HistogramOutline,
          visible: can('bill:view'),
        },
        {
          path: '/work-orders',
          label: '工单',
          icon: SetOutline,
          visible: can('work_order:view'),
        },
      ],
    },
    {
      title: '财务与对账',
      items: [
        {
          path: '/apartment-operations',
          label: '经营明细',
          icon: HistogramOutline,
          visible: can('ledger:view'),
        },
        {
          path: '/payments',
          label: '收支流水',
          icon: PayCircleOutline,
          visible: can('bill:view', 'expense:view'),
        },
        {
          path: '/expenses',
          label: '支出记录',
          icon: FileOutline,
          visible: can('expense:view'),
        },
        {
          path: '/deposits',
          label: '押金台账',
          icon: BillOutline,
          visible: can('deposit:view', 'master_lease:view'),
        },
      ],
    },
    {
      title: '房源与合同',
      items: [
        {
          path: base,
          label: '公寓档案',
          icon: LocationOutline,
          visible: !!id && can('apartment:view'),
        },
        {
          path: base + '/rooms/batch',
          label: '房间管理',
          icon: UnorderedListOutline,
          visible: !!id && can('room:manage') && can('room:view'),
        },
        {
          path:
            id && can('apartment:view')
              ? base + '?section=contracts'
              : '/master-leases',
          label: '拿房合同',
          icon: FileOutline,
          visible: can('master_lease:view'),
        },
        {
          path: '/people',
          label:
            compact && canViewTenants && canViewLandlords
              ? '租客与房东'
              : (peopleTitle ?? ''),
          icon: UserOutline,
          visible: !!peopleTitle,
        },
      ],
    },
    {
      title: '公寓管理',
      items: [
        {
          path: '/settings/team',
          label: compact ? '成员管理' : '成员与角色',
          icon: TeamOutline,
          visible: apartment.isOwner || can('user:manage'),
        },
        {
          path: '/settings/system',
          label: '公寓配置',
          icon: SetOutline,
          visible: !!apartment?.isOwner || can('settings:manage'),
        },
        {
          path: '/settings/fee-types',
          label: compact ? '附加费类型' : '合同内附加费类型',
          icon: BillOutline,
          visible: can('settings:manage'),
        },
        {
          path: '/imports/migration',
          label: '数据迁移',
          icon: UploadOutline,
          visible: can('import:manage', 'data:export'),
        },
      ],
    },
  ];
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => item.visible),
    }))
    .filter((group) => group.items.length > 0);
}
