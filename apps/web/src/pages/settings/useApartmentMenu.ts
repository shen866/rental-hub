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
import { useParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import usePeopleAccess from '../people/usePeopleAccess';
import { hasPermission } from '../../lib/permissions';

/** 工作台、功能面板和桌面侧栏共用同一组本寓首页入口。 */
export function useApartmentPages(surface: 'dashboard' | 'navigation') {
  const { user, apartment } = useAuth();
  const { propertyId } = useParams();
  const base = '/apartments/' + (apartment?.apartmentId ?? propertyId);
  return apartment || propertyId
    ? [
        {
          title: '房间',
          path: apartment ? '/apartments' : base + '/rooms',
          icon: UnorderedListOutline,
          visible: hasPermission(user, 'room:view'),
        },
        {
          title: '租约',
          path: apartment ? '/leases' : base + '/leases',
          icon: FileOutline,
          visible:
            hasPermission(user, 'lease:view') ||
            hasPermission(user, 'lease:manage'),
        },
        {
          title: '账单',
          path: apartment ? '/bills' : base + '/bills',
          icon: BillOutline,
          visible: hasPermission(user, 'bill:view'),
        },
        {
          title: '公寓档案',
          path: base,
          icon: LocationOutline,
          visible:
            surface === 'dashboard' && hasPermission(user, 'apartment:view'),
        },
      ].filter((item) => item.visible)
    : [];
}

/** 经营事项、核账和公寓管理分别按当前成员权限展示，零待办时仍能找到历史记录。 */
export default function useApartmentMenu(compact: boolean) {
  const { user, apartment } = useAuth();

  const { propertyId } = useParams();
  const id = apartment?.apartmentId ?? propertyId;
  const base = '/apartments/' + id;
  const organizationHome = !id;
  const organization = (label: string) =>
    propertyId ? label + '（全组织）' : label;
  const filtered = (path: string) =>
    propertyId && hasPermission(user, 'apartment:view')
      ? path + '?apartmentId=' + propertyId
      : path;
  const can = (...codes: string[]) =>
    codes.some((code) => hasPermission(user, code));
  const {
    title: peopleTitle,
    canViewTenants,
    canViewLandlords,
  } = usePeopleAccess();
  const groups = [
    {
      title: '业务查询',
      items: [
        {
          path: '/rooms/all',
          label: '全部房间',
          icon: UnorderedListOutline,
          visible: organizationHome && can('room:view'),
        },
        {
          path: '/leases',
          label: '全部租约',
          icon: FileOutline,
          visible: organizationHome && can('lease:view'),
        },
        {
          path: '/bills',
          label: '全部账单',
          icon: BillOutline,
          visible: organizationHome && can('bill:view'),
        },
      ],
    },
    {
      title: '日常经营',
      items: [
        {
          path: '/bookings',
          label: organization('预订'),
          icon: CalendarOutline,
          visible: can('lease:view', 'lease:manage'),
        },
        {
          path: '/checkouts',
          label: organization('退房结算'),
          icon: KeyOutline,
          visible: can('lease:view', 'master_lease:view'),
        },
        {
          path: filtered('/meter-readings'),
          label: '水电抄表',
          icon: HistogramOutline,
          visible: can('bill:view'),
        },
        {
          path: filtered('/work-orders'),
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
          label: organization('经营明细'),
          icon: HistogramOutline,
          visible: can('ledger:view'),
        },
        {
          path: filtered('/payments'),
          label: '收支流水',
          icon: PayCircleOutline,
          visible: can('bill:view', 'expense:view'),
        },
        {
          path: filtered('/expenses'),
          label: '支出记录',
          icon: FileOutline,
          visible: can('expense:view'),
        },
        {
          path: '/deposits',
          label: organization('押金台账'),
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
          label: apartment ? '房间管理' : '批量建房',
          icon: UnorderedListOutline,
          visible:
            !!id &&
            can('room:manage') &&
            can('room:view') &&
            (!!apartment || can('apartment:view')),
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
          label: organization(
            compact && canViewTenants && canViewLandlords
              ? '租客与房东'
              : (peopleTitle ?? ''),
          ),
          icon: UserOutline,
          visible: !!peopleTitle,
        },
      ],
    },
    {
      title: apartment ? '公寓管理' : '组织管理',
      items: [
        {
          path: '/settings/team',
          label: apartment
            ? compact
              ? '成员管理'
              : '成员与角色'
            : '员工与角色',
          icon: TeamOutline,
          visible: apartment
            ? apartment.isOwner || can('user:manage')
            : can('user:manage', 'role:manage'),
        },
        {
          path: '/settings/system',
          label: apartment ? '公寓配置' : '系统设置',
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
          label: organization('数据迁移'),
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
